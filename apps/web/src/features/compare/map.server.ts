// The compare map: the places being compared on the same tract tiles the live map draws, as one
// small SVG drawn on the server. Only the view's tracts are drawn, simplified to whole pixels, so
// it costs a few kilobytes and paints with the page. Pins and labels are HTML on top (the page
// places them from `pins`), so they stay crisp and use the type tokens.
import { ink, inkOf, svgPaint } from "@bludhaven/ui/tokens/ink";
import { immutable, json, manifest } from "../dossier/data.server";
import { worldX, worldY } from "../poster/geometry";
import { frameOf, meters } from "./mapframe";
import { decodeLayer, type MvtLayer } from "../poster/mvt";
import { tileBytes } from "../poster/poster.server";
import { decodeRing, FLOOD_CELL, FLOOD_KINDS, FLOOD_STEP, floodCellCorner, floodCellsIn, type FloodCell, type FloodIndex, type FloodKind } from "@bludhaven/schema/floodmap";

// Light-dark pairs (tokens/ink): the picture is set into the page, so it follows the page's theme.
const P = ink;

export interface MapPlace { at: [number, number] | null; tract: string | null }
export interface CompareMap {
  /** The picture, W×H CSS pixels. */
  svg: string;
  w: number;
  h: number;
  /** Where each place lands, in the picture's pixels; null when it has no point. */
  pins: ([number, number] | null)[];
  /** Straight-line distance between the first two places, in meters. */
  meters: number | null;
  /** Straight-line distance from the first place to each place, in meters (index 0 is 0). */
  apart: (number | null)[];
  /** Meters per 100 CSS pixels at the picture's zoom, for the scale bar. */
  per100: number;
  /** Center and zoom, for the link to the live map. */
  center: [number, number];
  zoom: number;
  /** The flood shapes drawn, when asked for and published: each kind in view with its look, for the key. */
  flood?: { kinds: FloodLook[]; asOf: FloodIndex["as_of"] | null } | null;
}

/**
 * How one kind of flood shape is drawn, so the key under the map shows the same swatch. Fills are
 * opaque and Sandy's surge is a hatch over them: see-through fills mixed into colors the key
 * doesn't have (violet under amber read as pink), so every color on the map is one in the key.
 */
export interface FloodLook { kind: FloodKind; fill: string; hatch?: boolean }
/** One color laid over another at an opacity, as the opaque color it shows. */
function over(top: string, base: string, a: number): string {
  const ch = (hex: string, i: number) => parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16);
  return "#" + [0, 1, 2].map((i) => Math.round(ch(top, i) * a + ch(base, i) * (1 - a)).toString(16).padStart(2, "0")).join("");
}
/** Blue for rain, violet for FEMA's zones, amber hatch for Sandy's surge: three sources, three hues. */
export const FLOOD_LOOK: Record<FloodKind, Omit<FloodLook, "kind">> = {
  rain: { fill: inkOf((p) => over(p.overlay, p.neutral, 0.3)) },
  rain_deep: { fill: inkOf((p) => over(p.overlay, p.neutral, 0.62)) },
  x500: { fill: P.change[2]! },
  a100: { fill: P.change[0]! },
  sandy: { fill: P.change[6]!, hatch: true },
};

/** A world pixel at zoom 0 back to [lon, lat]. */
const lonOf = (x: number) => (x / worldX(180, 0)) * 360 - 180;
const latOf = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / worldX(180, 0)))) * 180) / Math.PI;

/** A cell's side in FLOOD_STEPs. */
const EDGE = Math.round(FLOOD_CELL / FLOOD_STEP);

/** The flood shapes in a view as one path per kind, in view pixels; null when the set isn't published. */
async function floodPaths(zoom: number, x0: number, y0: number, w: number, h: number) {
  const m = await manifest("floodmap").catch(() => undefined);
  const dir = m?.files?.cells, ixPath = m?.files?.index;
  if (!dir) return null;
  const k = 2 ** zoom;
  const keys = floodCellsIn(lonOf(x0 / k), latOf((y0 + h) / k), lonOf((x0 + w) / k), latOf(y0 / k));
  const [ix, ...cells] = await Promise.all([
    ixPath ? immutable(ixPath, () => json<FloodIndex>(ixPath)).catch(() => undefined) : undefined,
    ...keys.map((key) => immutable(`${dir}${key}.json`, () => json<FloodCell>(`${dir}${key}.json`)).catch(() => undefined)),
  ]);
  const d: Partial<Record<FloodKind, string>> = {};
  cells.forEach((c, n) => {
    const cell = c as FloodCell | undefined;
    if (!cell) return;
    const [cx, cy] = keys[n]!.split("_").map(Number) as [number, number];
    const corner = floodCellCorner(cx, cy);
    for (const kind of FLOOD_KINDS)
      for (const poly of cell.kinds[kind] ?? [])
        for (const ring of poly) {
          let pts = "", px = NaN, py = NaN, n = 0, minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
          for (const [lon, lat] of decodeRing(ring, corner)) {
            const x = Math.round(worldX(lon, 0) * k - x0), y = Math.round(worldY(lat, 0) * k - y0);
            // As the tracts: points under 2 px from the last add bytes and nothing visible; steps are relative.
            // A point on the cell's edge is always kept: the neighbor cell's shape meets it there, and
            // dropping it would open a sliver between the two.
            const sx = Math.round((lon - corner[0]) / FLOOD_STEP), sy = Math.round((lat - corner[1]) / FLOOD_STEP);
            const onEdge = sx <= 0 || sy <= 0 || sx >= EDGE || sy >= EDGE;
            if (n && !onEdge && Math.abs(x - px) < 2 && Math.abs(y - py) < 2) continue;
            pts += n ? `${x - px < 0 ? "" : " "}${x - px}${y - py < 0 ? "" : " "}${y - py}` : `M${x} ${y}l`;
            px = x; py = y; n++;
            minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y);
          }
          // Puddles under 3 px and rings off the view are left out: they halve the picture's bytes.
          if (n < 3 || (maxx - minx < 3 && maxy - miny < 3) || maxx < 0 || minx > w || maxy < 0 || miny > h) continue;
          d[kind] = (d[kind] ?? "") + pts + "Z";
        }
  });
  return { d, asOf: (ix as FloodIndex | undefined)?.as_of ?? null };
}

interface Tile { x: number; y: number; layer: MvtLayer }

async function tiles(set: { url: string; minzoom: number; maxzoom: number }, zoom: number, x0: number, y0: number, w: number, h: number) {
  // A zoom below the view's: its tiles are already generalized, and at this size no one can tell.
  const tz = Math.min(set.maxzoom, Math.max(set.minzoom, Math.floor(zoom) - 1));
  const size = 512 * 2 ** (zoom - tz);
  const path = set.url.replace(/\/\{z\}\/\{x\}\/\{y\}\.mvt$/, "");
  const jobs: Promise<Tile | undefined>[] = [];
  for (let x = Math.floor(x0 / size); x <= Math.floor((x0 + w) / size); x++)
    for (let y = Math.floor(y0 / size); y <= Math.floor((y0 + h) / size); y++)
      jobs.push(tileBytes(`${path}/${tz}/${x}/${y}.mvt`).then((b) => {
        const layer = b ? decodeLayer(b, "geo") : undefined;
        return layer ? { x, y, layer } : undefined;
      }));
  return { size, list: (await Promise.all(jobs)).filter((t): t is Tile => !!t) };
}

/** A tile's features as path data in view pixels: whole pixels, repeated points dropped, off-view rings skipped. */
function paths(t: Tile, size: number, x0: number, y0: number, w: number, h: number, keep: (id: string) => boolean) {
  const k = size / t.layer.extent, ox = t.x * size - x0, oy = t.y * size - y0;
  let d = "";
  for (const f of t.layer.features) {
    if (!keep(f.id)) continue;
    for (const ring of f.rings) {
      let pts = "", n = 0, px = NaN, py = NaN, minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
      for (let i = 0; i < ring.length; i += 2) {
        const x = Math.round(ring[i]! * k + ox), y = Math.round(ring[i + 1]! * k + oy);
        // Points closer than 2 px to the last one add bytes and nothing visible.
        if (n && Math.abs(x - px) < 2 && Math.abs(y - py) < 2 && i < ring.length - 2) continue;
        // Relative steps after the first point: about half the bytes of absolute ones.
        pts += n ? `${x - px < 0 ? "" : " "}${x - px}${y - py < 0 ? "" : " "}${y - py}` : `M${x} ${y}l`;
        px = x; py = y; n++;
        minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y);
      }
      if (n < 3 || maxx < -8 || minx > w + 8 || maxy < -8 || miny > h + 8) continue;
      d += pts + "Z";
    }
  }
  return d;
}

// Wider than tall: the map sits under the verdict now, in a band about twice as wide as it is high.
export async function compareMap(places: MapPlace[], w = 760, h = 440, opts: { flood?: boolean } = {}): Promise<CompareMap | null> {
  const pts = places.map((p) => p.at).filter((p): p is [number, number] => !!p);
  if (!pts.length) return null;
  const geo = await manifest("geo").catch(() => undefined);
  const tract = geo?.tiles?.["tract-2020"], land = geo?.tiles?.borough;
  if (!tract || !land) return null;
  // The verdict sits above the map, not over it (Nov 30), so only a margin is kept at the top.
  const { zoom, x0, y0 } = frameOf(pts, w, h, 0.12);
  const [ta, tl, fl] = await Promise.all([tiles(tract, zoom, x0, y0, w, h), tiles(land, zoom, x0, y0, w, h), opts.flood ? floodPaths(zoom, x0, y0, w, h) : null]);
  const floodKinds = fl ? FLOOD_KINDS.filter((kind) => fl.d[kind]) : [];
  if (!ta.list.length) return null;
  const mine = new Set(places.map((p) => p.tract).filter((x): x is string => !!x));
  const clips: string[] = [], landD: string[] = [], areaD: string[] = [], hotD: string[] = [];
  const clipOf = (prefix: string, t: Tile, size: number) => {
    const id = `${prefix}${t.x}_${t.y}`;
    clips.push(`<clipPath id="${id}"><rect x="${Math.round(t.x * size - x0)}" y="${Math.round(t.y * size - y0)}" width="${Math.ceil(size) + 1}" height="${Math.ceil(size) + 1}"/></clipPath>`);
    return id;
  };
  for (const t of tl.list) {
    const d = paths(t, tl.size, x0, y0, w, h, () => true);
    if (d) landD.push(`<path clip-path="url(#${clipOf("l", t, tl.size)})" d="${d}"/>`);
  }
  for (const t of ta.list) {
    const all = paths(t, ta.size, x0, y0, w, h, () => true);
    if (!all) continue;
    const c = clipOf("t", t, ta.size);
    areaD.push(`<path clip-path="url(#${c})" d="${all}"/>`);
    const hot = paths(t, ta.size, x0, y0, w, h, (id) => mine.has(id));
    if (hot) hotD.push(`<path clip-path="url(#${c})" d="${hot}"/>`);
  }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${svgPaint(null).style}<defs>${clips.join("")}</defs>` +
    `<rect width="${w}" height="${h}" fill="${P.water}"/>` +
    `<g fill="${P.land}" stroke="${P.coast}" stroke-width="1">${landD.join("")}</g>` +
    `<g fill="${P.neutral}" stroke="${P.water}" stroke-width="1">${areaD.join("")}</g>` +
    // Flood shapes over the areas. With the flood maps the tract outline is left off: the subject
    // is the water, not the census tract.
    // FEMA's zones run out over the rivers: the shapes are clipped to land, so the water stays water.
    (floodKinds.length
      ? `<clipPath id="fland">${landD.join("")}</clipPath>` +
        `<pattern id="fhatch" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)"><rect width="2" height="6" fill="${FLOOD_LOOK.sandy.fill}"/></pattern>` +
        // Shapes are cut at cell edges, so two halves of one zone meet along a line that anti-aliasing
        // draws as a dark seam. Solid fills get a 1 px outline of their own color to close it.
        `<g clip-path="url(#fland)">${floodKinds.map((kind) => (FLOOD_LOOK[kind].hatch ? `<path fill="url(#fhatch)" d="${fl!.d[kind]}"/>` : `<path fill="${FLOOD_LOOK[kind].fill}" stroke="${FLOOD_LOOK[kind].fill}" stroke-width="1" stroke-linejoin="round" d="${fl!.d[kind]}"/>`)).join("")}</g>`
      : "") +
    (fl ? "" : `<g fill="${P.selection}" fill-opacity="0.08" stroke="${P.selection}" stroke-width="1.5">${hotD.join("")}</g>`) +
    `</svg>`;
  const k = 2 ** zoom;
  const pins = places.map((p) => (p.at ? ([worldX(p.at[0], 0) * k - x0, worldY(p.at[1], 0) * k - y0] as [number, number]) : null));
  const lat = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const per100 = (100 * 40075016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * k);
  const a = places[0]?.at, b = places[1]?.at;
  return {
    svg, w, h, pins, per100, zoom,
    ...(opts.flood ? { flood: fl ? { kinds: floodKinds.map((kind) => ({ kind, ...FLOOD_LOOK[kind] })), asOf: fl.asOf } : null } : {}),
    meters: a && b ? meters(a, b) : null,
    apart: places.map((p) => (a && p.at ? meters(a, p.at) : null)),
    center: [pts.reduce((s, p) => s + p[0], 0) / pts.length, lat],
  };
}
