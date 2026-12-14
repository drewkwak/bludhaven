// Reads the basemap tiles a street map needs and draws it (streetmap.ts). The tiles are hashed, so
// one picture per view never changes: kept in the isolate, least recently used dropped first.
import { blockOf, type BlockFile } from "@bludhaven/schema/building";
import { decodeLayer, layerExtent, type MvtFeature } from "../../poster/mvt";
import { prettyAddress } from "../format";
import { tileBytes, warmTile } from "../../poster/poster.server";
import { worldX, worldY } from "../../poster/geometry";
import { drawStreetMap, LOT_MIN_Z, lotRings, lotView, MAP_Z, tileZoom, tilesFor, TILE_Z, type AreaTile, type MapPoint, type StreetTile } from "./streetmap";
import { FOOT_CELL_M, footCellKey, footCellOf, footXY, type FootCell } from "@bludhaven/schema/footprints";
import { ring } from "./hologram/scene";
import { schemeParam, type Scheme } from "@bludhaven/ui/tokens/ink";

/**
 * Finished values by key, least recently used dropped first. Only settled values are kept, never
 * work in progress: a pending promise belongs to the request that started it, and once that request
 * ends (a page left quickly cancels it) the promise can never settle for any other request.
 */
function settled<V>(max: number) {
  const m = new Map<string, { v: V }>();
  return {
    get(k: string) {
      const hit = m.get(k);
      if (hit) { m.delete(k); m.set(k, hit); }
      return hit;
    },
    set(k: string, v: V) {
      m.set(k, { v });
      const oldest = m.keys().next();
      if (m.size > max && !oldest.done) m.delete(oldest.value);
    },
  };
}

const kept = settled<string>(32);

/**
 * One basemap tile's streets, water, parks and buildings. `buildings` false (a view too far out to
 * draw them) leaves the buildings layer undecoded, most of a tile's work, keeping only its extent.
 */
async function streetTile(base: string, x: number, y: number, { z = TILE_Z, buildings: all = true }: { z?: number; buildings?: boolean } = {}): Promise<StreetTile | null> {
  const b = await tileBytes(`${base}/${z}/${x}/${y}.mvt`);
  if (!b) return null;
  const layer = (name: string, props: string[] = []) => decodeLayer(b, name, "kind", props);
  const buildings = all ? layer("buildings") : outline(b, "buildings"), roads = layer("roads", ["name"]), water = layer("water"), landuse = layer("landuse");
  const parks = featuresOf(landuse).filter((f) => /park|garden|cemetery|grass|playground|pitch|recreation/.test(f.id));
  return { x, y, z, extent: buildings?.extent ?? roads?.extent ?? 4096, buildings: featuresOf(buildings), roads: featuresOf(roads), water: featuresOf(water), parks };
}
const featuresOf = (l: { features: MvtFeature[] } | undefined) => l?.features ?? [];

/** A layer's extent with no features (layerExtent), or undefined when the tile has no such layer. */
function outline(b: Uint8Array, name: string) {
  const extent = layerExtent(b, name);
  return extent == null ? undefined : { extent, features: [] };
}

/** The street map around a point, or null when the basemap is not published. `base` is the basemap's tile path (tiles/basemap.<hash>). */
export function streetMap(base: string, center: readonly [number, number], points: MapPoint[], w = 960, h = 640, z = MAP_Z, own?: [number, number][][], scheme: Scheme | null = null): Promise<string | null> {
  const key = `${scheme ?? "auto"}|${base}|${center[0].toFixed(5)},${center[1].toFixed(5)}|${w}x${h}|z${z}|own${own?.length ?? 0}|${points.map((p) => `${p.id}:${p.role}`).join(",")}`;
  const hit = kept.get(key);
  if (hit) return Promise.resolve(hit.v);
  const v = (async () => {
    const tiles = (await Promise.all(tilesFor(center, w, h, z).map(([x, y]) => streetTile(base, x, y)))).filter((t): t is StreetTile => t != null);
    return tiles.length ? drawStreetMap({ tiles, center, w, h, points, z, own, scheme }) : null;
  })();
  void v.then((svg) => { if (svg) kept.set(key, svg); }, () => undefined);
  return v;
}

const svgHeaders = { "content-type": "image/svg+xml", "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" };

/**
 * The query a building page puts on its map's URL. Both paths are hashed, so the data never changes;
 * `v` is the drawing's own version, raised when the picture's code changes (2: "St James" reads Saint,
 * not Street), so a year-long cache doesn't keep the old picture.
 */
const DRAWING = "4";
/** `cells`: the footprints set's folder, so the picture fills every building on the lot and fits a wide one (3; 4 fits wider campuses). */
export const streetMapSrc = (bbl: string, tiles: string, lots: string, cells?: string | null) =>
  `/streetmap.svg?${new URLSearchParams({ b: bbl, t: tiles, l: lots, ...(cells ? { f: cells } : {}), v: DRAWING })}`;

/** The basemap's tile path from the geo manifest's URL template (tiles/basemap.<hash>/{z}/{x}/{y}.mvt). */
export const basemapBase = (url: string | undefined) => url?.replace(/\/\{z\}.*$/, "") ?? null;

/**
 * /streetmap.svg?b=<bbl>&t=<basemap path>&l=<lots prefix>: the lot's footprint, filled, with the
 * other lots on its tax block outlined, on the streets around it.
 */
export async function streetMapResponse(
  req: Request,
  readBlock: (path: string) => Promise<BlockFile | undefined>,
  readCell?: (path: string) => Promise<FootCell | undefined>,
): Promise<Response> {
  const q = new URL(req.url).searchParams;
  const bbl = q.get("b") ?? "", base = q.get("t") ?? "", lots = q.get("l") ?? "", cells = q.get("f") ?? "";
  // s=2: twice the width and height around the lot, for the map once someone moves it (PanMap).
  const wide = q.get("s") === "2" ? 2 : 1;
  if (!/^[1-5]\d{9}$/.test(bbl) || !/^tiles\/basemap\.[0-9a-z]+$/.test(base) || !/^buildings\/[\w.-]+\/lots\/$/.test(lots))
    return new Response("bad street map request", { status: 400 });
  if (cells && !/^footprints\/[\w.-]+\/(cells\/)?$/.test(cells)) return new Response("bad street map request", { status: 400 });
  try {
    const block = await readBlock(`${lots}${blockOf(bbl)}.json`);
    const lot = block?.lots[bbl];
    if (!lot || lot.lon == null || lot.lat == null) return new Response("no such lot", { status: 404, headers: { "cache-control": "no-store" } });
    const points: MapPoint[] = [{ id: bbl, lon: lot.lon, lat: lot.lat, role: "this", ...(lot.a ? { label: prettyAddress(lot.a) ?? lot.a } : {}) }];
    for (const [k, l] of Object.entries(block.lots))
      if (k !== bbl && l.lon != null && l.lat != null) points.push({ id: k, lon: l.lon, lat: l.lat, role: "near" });
    // The lot's own buildings, from the footprints cells (ownRings). A missing cell only loses its buildings.
    const own = cells && readCell ? await ownRings(lot.lon, lot.lat, bbl, (k) => readCell(`${cells}${footCellKey(...k)}.json`).catch(() => undefined)) : [];
    // The view is worked out on the page's own picture, so the wide one (s=2) keeps its scale and middle.
    const view = lotView([lot.lon, lot.lat], own, 960, 640);
    const svg = await streetMap(base, view.center, points, 960 * wide, 640 * wide, view.z, own, schemeParam(q.get("th")));
    if (!svg) throw new Error("no basemap tiles for this view");
    return new Response(svg, { headers: svgHeaders });
  } catch (e) {
    return new Response(String(e), { status: 502, headers: { "cache-control": "no-store" } });
  }
}

/** How close to the 3 × 3 cells' edge a lot's building may come before the 5 × 5 are read too. */
const EDGE_M = FOOT_CELL_M / 2;

/**
 * A lot's own buildings: the 3 × 3 footprint cells around its point (9 reads), and the 5 × 5 (25) only
 * when those hold none of the lot's buildings or one comes within EDGE_M of their edge: a campus whose
 * point sits at one end (a housing development's first address) still shows whole, and a lot of one
 * or two buildings, almost every lot, waits on 9 reads instead of 25.
 */
export async function ownRings(
  lon: number,
  lat: number,
  bbl: string,
  read: (k: [number, number]) => Promise<FootCell | undefined>,
): Promise<[number, number][][]> {
  const got = async (ks: [number, number][]) => (await Promise.all(ks.map(read))).filter((c): c is FootCell => !!c);
  const near = await got(ring(lon, lat, 0, 1));
  const own = lotRings(near, bbl);
  const [ix, iy] = footCellOf(...footXY(lon, lat));
  const x0 = (ix - 1) * FOOT_CELL_M + EDGE_M, x1 = (ix + 2) * FOOT_CELL_M - EDGE_M;
  const y0 = (iy - 1) * FOOT_CELL_M + EDGE_M, y1 = (iy + 2) * FOOT_CELL_M - EDGE_M;
  const out = own.some((r) => r.some(([lo, la]) => {
    const [x, y] = footXY(lo, la);
    return x < x0 || x > x1 || y < y0 || y > y1;
  }));
  return own.length && !out ? own : lotRings([...near, ...(await got(ring(lon, lat, 2, 2)))], bbl);
}

const PLACE_Z = { tract: 16, nta: 15, zip: 15 } as const;
export type MapPlaceKind = keyof typeof PLACE_Z;

/** The query a place page puts on its map's URL; every path in it is hashed. */
export const placeMapSrc = (kind: MapPlaceKind, id: string, at: readonly [number, number], tiles: string, area: string, areaZ: number) =>
  `/placemap.svg?${new URLSearchParams({ k: kind, id, c: `${at[0].toFixed(5)},${at[1].toFixed(5)}`, t: tiles, a: area, az: String(areaZ) })}`;

const unX = (x: number, z: number) => (x / (512 * 2 ** z)) * 360 - 180;
const unY = (y: number, z: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / (512 * 2 ** z)))) * 180) / Math.PI;

/**
 * Boundary tiles, decoded, by path: the archives are hashed, so a tile never changes. A place map
 * fits its view in rounds whose tiles overlap, and neighbouring places share tiles, so each is read
 * and decoded once per isolate once read. Reads still in progress are shared only within one
 * drawing (`reading`). Boundary tiles are small (one layer of outlines); least recently used dropped first.
 */
const areaKept = settled<AreaTile | null>(256);
type Reading = Map<string, Promise<AreaTile | null>>;
function areaTile(base: string, tz: number, [x, y]: readonly [number, number], reading: Reading): Promise<AreaTile | null> {
  const path = `${base}/${tz}/${x}/${y}.mvt`;
  const hit = areaKept.get(path);
  if (hit) return Promise.resolve(hit.v);
  let v = reading.get(path);
  if (!v) {
    v = tileBytes(path).then((b) => {
      const l = b ? decodeLayer(b, "geo") : undefined;
      return l ? { x, y, z: tz, extent: l.extent, features: l.features } : null;
    });
    reading.set(path, v);
    void v.then((t) => areaKept.set(path, t), () => undefined);
  }
  return v;
}

async function areaTiles(base: string, maxZ: number, center: readonly [number, number], w: number, h: number, z: number, reading: Reading): Promise<AreaTile[]> {
  const tz = tileZoom(z, maxZ);
  const got = await Promise.all(tilesFor(center, w, h, z, tz).map((xy) => areaTile(base, tz, xy, reading)));
  return got.filter((t): t is AreaTile => t != null);
}

/** The world box (at zoom z) of one area's pieces in a set of tiles. */
function boxOf(tiles: AreaTile[], id: string, z: number) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const t of tiles) {
    const tw = 512 * 2 ** (z - t.z), s = tw / t.extent;
    for (const f of t.features) if (f.id === id) for (const r of f.rings) for (let i = 0; i < r.length; i += 2) {
      // Tile buffers reach past the tile; clamp so a clipped piece's box stays inside its tile.
      const x = t.x * tw + Math.min(tw, Math.max(0, r[i]! * s)), y = t.y * tw + Math.min(tw, Math.max(0, r[i + 1]! * s));
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  return x0 === Infinity ? null : { x0, y0, x1, y1 };
}

/** A place's map (placeMapResponse), or null when its tiles don't have it. */
async function drawPlace(p: { kind: MapPlaceKind; id: string; c: readonly [number, number]; base: string; area: string; az: number; th: string | null }): Promise<string | null> {
  const { kind, id, c, base, area, az, th } = p;
  const w = 960, h = 640;
  let z = PLACE_Z[kind], center: readonly [number, number] = c;
  // The basemap's header and the directories around the place start now; its tiles are read last.
  warmTile(`${base}/${tileZoom(z)}/${Math.floor(worldX(center[0], tileZoom(z)) / 512)}/${Math.floor(worldY(center[1], tileZoom(z)) / 512)}.mvt`);
  // Each round's tiles (twice the view, around the same point) start while the round before is
  // read, in case the place doesn't fit; a round that isn't needed only costs its small tiles.
  const round = new Map<number, Promise<AreaTile[]>>(), reading: Reading = new Map();
  const roundAt = (zz: number) => {
    let r = round.get(zz);
    if (!r) round.set(zz, (r = areaTiles(area, az, center, w * 2, h * 2, zz, reading)));
    return r;
  };
  const ahead = (zz: number, i: number) => { if (zz > 11 && i <= 3) void roundAt(zz - 1).catch(() => undefined); };
  ahead(z, 0);
  let tiles = await roundAt(z);
  // Fit: the place's box, from tiles twice the view so a place off its center point is still found.
  for (let i = 0; i < 4; i++) {
    const b = boxOf(tiles, id, z);
    if (!b) return null;
    if ((b.x1 - b.x0 > w * 0.8 || b.y1 - b.y0 > h * 0.8) && z > 11) { z -= 1; ahead(z, i + 1); tiles = await roundAt(z); continue; }
    center = [unX((b.x0 + b.x1) / 2, z), unY((b.y0 + b.y1) / 2, z)];
    break;
  }
  const [st, at] = await Promise.all([
    Promise.all(tilesFor(center, w, h, z, tileZoom(z)).map(([x, y]) => streetTile(base, x, y, { z: tileZoom(z), buildings: z >= LOT_MIN_Z }))),
    areaTiles(area, az, center, w, h, z, reading),
  ]);
  const streets = st.filter((t): t is StreetTile => t != null);
  return streets.length ? drawStreetMap({ tiles: streets, center, w, h, z, points: [], area: { id, tiles: at }, scheme: schemeParam(th) }) : null;
}

/**
 * /placemap.svg?k=<kind>&id=<id>&c=<lon,lat>&t=<basemap>&a=<area tiles>&az=<their max zoom>: a place cut out
 * of a dimmed city, its streets inside. Starts close and steps out until the whole place fits.
 */
export async function placeMapResponse(req: Request): Promise<Response> {
  const q = new URL(req.url).searchParams;
  const kind = q.get("k") as MapPlaceKind, id = q.get("id") ?? "", base = q.get("t") ?? "", area = q.get("a") ?? "", az = Number(q.get("az"));
  const c = (q.get("c") ?? "").split(",").map(Number);
  if (!Object.hasOwn(PLACE_Z, kind) || !/^[\w-]{1,16}$/.test(id) || !/^tiles\/basemap\.[0-9a-z]+$/.test(base) || !/^tiles\/(tract|nta|zip)-2020\.[0-9a-z]+$/.test(area)
    || !(az >= 8 && az <= 16) || c.length !== 2 || !c.every(Number.isFinite))
    return new Response("bad place map request", { status: 400 });
  const key = req.url;
  const hit = kept.get(key);
  if (hit) return new Response(hit.v, { headers: svgHeaders });
  const draw = () => drawPlace({ kind, id, c: [c[0]!, c[1]!], base, area, az, th: q.get("th") });
  try {
    // A tile fetch can drop; draw once more on fresh reads before answering 502.
    const out = await draw().catch((e: unknown) => {
      console.error("placemap: drawing again after", String(e).slice(0, 200));
      return draw();
    });
    if (!out) return new Response("no tiles for this place", { status: 404, headers: { "cache-control": "no-store" } });
    kept.set(key, out);
    return new Response(out, { headers: svgHeaders });
  } catch (e) {
    console.error("placemap failed", String(e).slice(0, 200));
    return new Response(String(e), { status: 502, headers: { "cache-control": "no-store" } });
  }
}
