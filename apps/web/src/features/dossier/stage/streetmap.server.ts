// Server-side basemap/boundary tile reader & cached SVG responder for building and place maps.
import { blockOf, type BlockFile } from "@bludhaven/schema/building";
import { FOOT_CELL_M, footCellKey, footCellOf, footXY, type FootCell } from "@bludhaven/schema/footprints";
import { schemeParam, type Scheme } from "@bludhaven/ui/tokens/ink";
import { decodeLayer, layerExtent, type MvtFeature } from "../../poster/mvt";
import { tileBytes, warmTile } from "../../poster/poster.server";
import { worldX, worldY } from "../../poster/geometry";
import { prettyAddress } from "../format";
import { ring } from "./hologram/scene";
import { drawStreetMap, LOT_MIN_Z, lotRings, lotView, MAP_Z, TILE_Z, tileZoom, tilesFor, type AreaTile, type MapPoint, type StreetTile } from "./streetmap";

const KEEP = 32, AREA_KEEP = 256, DRAWING = "4", EDGE_M = FOOT_CELL_M / 2;
const kept = new Map<string, Promise<string | null>>(), areaKept = new Map<string, Promise<AreaTile | null>>();
const svgHeaders = { "content-type": "image/svg+xml", "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" };

function lru<V>(map: Map<string, Promise<V>>, max: number, key: string, make: () => Promise<V>): Promise<V> {
  const hit = map.get(key);
  if (hit) { map.delete(key); map.set(key, hit); return hit; }
  const v = make();
  map.set(key, v);
  v.catch(() => map.delete(key));
  if (map.size > max) map.delete(map.keys().next().value!);
  return v;
}

const featuresOf = (l: { features: MvtFeature[] } | undefined) => l?.features ?? [];
async function streetTile(base: string, x: number, y: number, { z = TILE_Z, buildings: all = true }: { z?: number; buildings?: boolean } = {}): Promise<StreetTile | null> {
  const b = await tileBytes(`${base}/${z}/${x}/${y}.mvt`);
  if (!b) return null;
  const layer = (name: string, props: string[] = []) => decodeLayer(b, name, "kind", props);
  const ext = all ? undefined : layerExtent(b, "buildings");
  const buildings = all ? layer("buildings") : ext == null ? undefined : { extent: ext, features: [] as MvtFeature[] };
  const roads = layer("roads", ["name"]), water = layer("water"), landuse = layer("landuse");
  const parks = featuresOf(landuse).filter((f) => /park|garden|cemetery|grass|playground|pitch|recreation/.test(f.id));
  return { x, y, z, extent: buildings?.extent ?? roads?.extent ?? 4096, buildings: featuresOf(buildings), roads: featuresOf(roads), water: featuresOf(water), parks };
}

export function streetMap(base: string, center: readonly [number, number], points: MapPoint[], w = 960, h = 640, z = MAP_Z, own?: [number, number][][], scheme: Scheme | null = null): Promise<string | null> {
  const key = `${scheme ?? "auto"}|${base}|${center[0].toFixed(5)},${center[1].toFixed(5)}|${w}x${h}|z${z}|own${own?.length ?? 0}|${points.map((p) => `${p.id}:${p.role}`).join(",")}`;
  return lru(kept, KEEP, key, async () => {
    const tiles = (await Promise.all(tilesFor(center, w, h, z).map(([x, y]) => streetTile(base, x, y)))).filter((t): t is StreetTile => t != null);
    return tiles.length ? drawStreetMap({ tiles, center, w, h, points, z, own, scheme }) : null;
  });
}

export const streetMapSrc = (bbl: string, tiles: string, lots: string, cells?: string | null) =>
  `/streetmap.svg?${new URLSearchParams({ b: bbl, t: tiles, l: lots, ...(cells ? { f: cells } : {}), v: DRAWING })}`;
export const basemapBase = (url: string | undefined) => url?.replace(/\/\{z\}.*$/, "") ?? null;

export async function streetMapResponse(req: Request, readBlock: (path: string) => Promise<BlockFile | undefined>, readCell?: (path: string) => Promise<FootCell | undefined>): Promise<Response> {
  const q = new URL(req.url).searchParams;
  const bbl = q.get("b") ?? "", base = q.get("t") ?? "", lots = q.get("l") ?? "", cells = q.get("f") ?? "", wide = q.get("s") === "2" ? 2 : 1;
  if (!/^[1-5]\d{9}$/.test(bbl) || !/^tiles\/basemap\.[0-9a-z]+$/.test(base) || !/^buildings\/[\w.-]+\/lots\/$/.test(lots))
    return new Response("bad street map request", { status: 400 });
  if (cells && !/^footprints\/[\w.-]+\/(cells\/)?$/.test(cells)) return new Response("bad street map request", { status: 400 });
  try {
    const block = await readBlock(`${lots}${blockOf(bbl)}.json`), lot = block?.lots[bbl];
    if (!lot || lot.lon == null || lot.lat == null) return new Response("no such lot", { status: 404, headers: { "cache-control": "no-store" } });
    const points: MapPoint[] = [
      { id: bbl, lon: lot.lon, lat: lot.lat, role: "this", ...(lot.a ? { label: prettyAddress(lot.a) ?? lot.a } : {}) },
      ...Object.entries(block.lots).flatMap(([k, l]) => (k !== bbl && l.lon != null && l.lat != null ? [{ id: k, lon: l.lon, lat: l.lat, role: "near" as const }] : [])),
    ];
    const own = cells && readCell ? await ownRings(lot.lon, lot.lat, bbl, (k) => readCell(`${cells}${footCellKey(...k)}.json`).catch(() => undefined)) : [];
    const view = lotView([lot.lon, lot.lat], own, 960, 640);
    const svg = await streetMap(base, view.center, points, 960 * wide, 640 * wide, view.z, own, schemeParam(q.get("th")));
    if (!svg) throw new Error("no basemap tiles for this view");
    return new Response(svg, { headers: svgHeaders });
  } catch (e) {
    return new Response(String(e), { status: 502, headers: { "cache-control": "no-store" } });
  }
}

export async function ownRings(lon: number, lat: number, bbl: string, read: (k: [number, number]) => Promise<FootCell | undefined>): Promise<[number, number][][]> {
  const got = async (ks: [number, number][]) => (await Promise.all(ks.map(read))).filter((c): c is FootCell => !!c);
  const near = await got(ring(lon, lat, 0, 1)), own = lotRings(near, bbl), [ix, iy] = footCellOf(...footXY(lon, lat));
  const x0 = (ix - 1) * FOOT_CELL_M + EDGE_M, x1 = (ix + 2) * FOOT_CELL_M - EDGE_M, y0 = (iy - 1) * FOOT_CELL_M + EDGE_M, y1 = (iy + 2) * FOOT_CELL_M - EDGE_M;
  const out = own.some((r) => r.some(([lo, la]) => { const [x, y] = footXY(lo, la); return x < x0 || x > x1 || y < y0 || y > y1; }));
  return own.length && !out ? own : lotRings([...near, ...(await got(ring(lon, lat, 2, 2)))], bbl);
}

const PLACE_Z = { tract: 16, nta: 15, zip: 15 } as const;
export type MapPlaceKind = keyof typeof PLACE_Z;
export const placeMapSrc = (kind: MapPlaceKind, id: string, at: readonly [number, number], tiles: string, area: string, areaZ: number) =>
  `/placemap.svg?${new URLSearchParams({ k: kind, id, c: `${at[0].toFixed(5)},${at[1].toFixed(5)}`, t: tiles, a: area, az: String(areaZ) })}`;

const unX = (x: number, z: number) => (x / (512 * 2 ** z)) * 360 - 180;
const unY = (y: number, z: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / (512 * 2 ** z)))) * 180) / Math.PI;

const areaTile = (base: string, tz: number, x: number, y: number) =>
  lru(areaKept, AREA_KEEP, `${base}/${tz}/${x}/${y}.mvt`, () =>
    tileBytes(`${base}/${tz}/${x}/${y}.mvt`).then((b) => { const l = b ? decodeLayer(b, "geo") : undefined; return l ? { x, y, z: tz, extent: l.extent, features: l.features } : null; }),
  );
async function areaTiles(base: string, maxZ: number, center: readonly [number, number], w: number, h: number, z: number) {
  const tz = tileZoom(z, maxZ);
  return (await Promise.all(tilesFor(center, w, h, z, tz).map(([x, y]) => areaTile(base, tz, x, y)))).filter((t): t is AreaTile => t != null);
}

function boxOf(tiles: AreaTile[], id: string, z: number) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const t of tiles) {
    const tw = 512 * 2 ** (z - t.z), s = tw / t.extent;
    for (const f of t.features) if (f.id === id) for (const r of f.rings) for (let i = 0; i < r.length; i += 2) {
      const x = t.x * tw + Math.min(tw, Math.max(0, r[i]! * s)), y = t.y * tw + Math.min(tw, Math.max(0, r[i + 1]! * s));
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  return x0 === Infinity ? null : { x0, y0, x1, y1 };
}

async function drawPlace({ kind, id, c, base, area, az, th }: { kind: MapPlaceKind; id: string; c: readonly [number, number]; base: string; area: string; az: number; th: string | null }) {
  const w = 960, h = 640;
  let z = PLACE_Z[kind], center: readonly [number, number] = c;
  warmTile(`${base}/${tileZoom(z)}/${Math.floor(worldX(center[0], tileZoom(z)) / 512)}/${Math.floor(worldY(center[1], tileZoom(z)) / 512)}.mvt`);
  const round = new Map<number, Promise<AreaTile[]>>();
  const roundAt = (zz: number) => round.get(zz) ?? round.set(zz, areaTiles(area, az, center, w * 2, h * 2, zz)).get(zz)!;
  const ahead = (zz: number, i: number) => { if (zz > 11 && i <= 3) void roundAt(zz - 1).catch(() => undefined); };
  ahead(z, 0);
  let tiles = await roundAt(z);
  for (let i = 0; i < 4; i++) {
    const b = boxOf(tiles, id, z);
    if (!b) return null;
    if ((b.x1 - b.x0 > w * 0.8 || b.y1 - b.y0 > h * 0.8) && z > 11) { z -= 1; ahead(z, i + 1); tiles = await roundAt(z); continue; }
    center = [unX((b.x0 + b.x1) / 2, z), unY((b.y0 + b.y1) / 2, z)];
    break;
  }
  const [st, at] = await Promise.all([
    Promise.all(tilesFor(center, w, h, z, tileZoom(z)).map(([x, y]) => streetTile(base, x, y, { z: tileZoom(z), buildings: z >= LOT_MIN_Z }))),
    areaTiles(area, az, center, w, h, z),
  ]);
  const streets = st.filter((t): t is StreetTile => t != null);
  return streets.length ? drawStreetMap({ tiles: streets, center, w, h, z, points: [], area: { id, tiles: at }, scheme: schemeParam(th) }) : null;
}

export async function placeMapResponse(req: Request): Promise<Response> {
  const q = new URL(req.url).searchParams;
  const kind = q.get("k") as MapPlaceKind, id = q.get("id") ?? "", base = q.get("t") ?? "", area = q.get("a") ?? "", az = Number(q.get("az"));
  const c = (q.get("c") ?? "").split(",").map(Number);
  if (!Object.hasOwn(PLACE_Z, kind) || !/^[\w-]{1,16}$/.test(id) || !/^tiles\/basemap\.[0-9a-z]+$/.test(base) || !/^tiles\/(tract|nta|zip)-2020\.[0-9a-z]+$/.test(area) || !(az >= 8 && az <= 16) || c.length !== 2 || !c.every(Number.isFinite))
    return new Response("bad place map request", { status: 400 });
  try {
    const out = await lru(kept, KEEP, req.url, () => drawPlace({ kind, id, c: [c[0]!, c[1]!], base, area, az, th: q.get("th") }));
    if (!out) { kept.delete(req.url); return new Response("no tiles for this place", { status: 404, headers: { "cache-control": "no-store" } }); }
    return new Response(out, { headers: svgHeaders });
  } catch (e) {
    return new Response(String(e), { status: 502, headers: { "cache-control": "no-store" } });
  }
}
