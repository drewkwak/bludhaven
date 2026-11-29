// The compare map: the places being compared on the same tract tiles the live map draws, as one
// small SVG drawn on the server. Only the view's tracts are drawn, simplified to whole pixels, so
// it costs a few kilobytes and paints with the page. Pins and labels are HTML on top (the page
// places them from `pins`), so they stay crisp and use the type tokens.
import palettes from "@bludhaven/ui/palettes.json";
import { manifest } from "../dossier/data.server";
import { worldX, worldY } from "../poster/geometry";
import { frameOf, meters } from "./mapframe";
import { decodeLayer, type MvtLayer } from "../poster/mvt";
import { tileBytes } from "../poster/poster.server";

const P = palettes.dark;

export interface MapPlace {
  at: [number, number] | null;
  tract: string | null;
}
export interface CompareMap {
  /** The picture, W×H CSS pixels. */
  svg: string;
  w: number;
  h: number;
  /** Where each place lands, in the picture's pixels; null when it has no point. */
  pins: ([number, number] | null)[];
  /** Straight-line distance between the first two places, in meters. */
  meters: number | null;
  /** Meters per 100 CSS pixels at the picture's zoom, for the scale bar. */
  per100: number;
  /** Center and zoom, for the link to the live map. */
  center: [number, number];
  zoom: number;
}

interface Tile {
  x: number;
  y: number;
  layer: MvtLayer;
}

async function tiles(
  set: { url: string; minzoom: number; maxzoom: number },
  zoom: number,
  x0: number,
  y0: number,
  w: number,
  h: number,
) {
  // A zoom below the view's: its tiles are already generalized, and at this size no one can tell.
  const tz = Math.min(set.maxzoom, Math.max(set.minzoom, Math.floor(zoom) - 1));
  const size = 512 * 2 ** (zoom - tz);
  const path = set.url.replace(/\/\{z\}\/\{x\}\/\{y\}\.mvt$/, "");
  const jobs: Promise<Tile | undefined>[] = [];
  for (let x = Math.floor(x0 / size); x <= Math.floor((x0 + w) / size); x++)
    for (let y = Math.floor(y0 / size); y <= Math.floor((y0 + h) / size); y++)
      jobs.push(
        tileBytes(`${path}/${tz}/${x}/${y}.mvt`).then((b) => {
          const layer = b ? decodeLayer(b, "geo") : undefined;
          return layer ? { x, y, layer } : undefined;
        }),
      );
  return {
    size,
    list: (await Promise.all(jobs)).filter((t): t is Tile => !!t),
  };
}

/** A tile's features as path data in view pixels: whole pixels, repeated points dropped, off-view rings skipped. */
function paths(
  t: Tile,
  size: number,
  x0: number,
  y0: number,
  w: number,
  h: number,
  keep: (id: string) => boolean,
) {
  const k = size / t.layer.extent,
    ox = t.x * size - x0,
    oy = t.y * size - y0;
  let d = "";
  for (const f of t.layer.features) {
    if (!keep(f.id)) continue;
    for (const ring of f.rings) {
      let pts = "",
        n = 0,
        px = NaN,
        py = NaN,
        minx = Infinity,
        maxx = -Infinity,
        miny = Infinity,
        maxy = -Infinity;
      for (let i = 0; i < ring.length; i += 2) {
        const x = Math.round(ring[i]! * k + ox),
          y = Math.round(ring[i + 1]! * k + oy);
        // Points closer than 2 px to the last one add bytes and nothing visible.
        if (
          n &&
          Math.abs(x - px) < 2 &&
          Math.abs(y - py) < 2 &&
          i < ring.length - 2
        )
          continue;
        // Relative steps after the first point: about half the bytes of absolute ones.
        pts += n
          ? `${x - px < 0 ? "" : " "}${x - px}${y - py < 0 ? "" : " "}${y - py}`
          : `M${x} ${y}l`;
        px = x;
        py = y;
        n++;
        minx = Math.min(minx, x);
        maxx = Math.max(maxx, x);
        miny = Math.min(miny, y);
        maxy = Math.max(maxy, y);
      }
      if (n < 3 || maxx < -8 || minx > w + 8 || maxy < -8 || miny > h + 8)
        continue;
      d += pts + "Z";
    }
  }
  return d;
}

export async function compareMap(
  places: MapPlace[],
  w = 760,
  h = 640,
): Promise<CompareMap | null> {
  const pts = places.map((p) => p.at).filter((p): p is [number, number] => !!p);
  if (!pts.length) return null;
  const geo = await manifest("geo").catch(() => undefined);
  const tract = geo?.tiles?.["tract-2020"],
    land = geo?.tiles?.borough;
  if (!tract || !land) return null;
  const { zoom, x0, y0 } = frameOf(pts, w, h);
  const [ta, tl] = await Promise.all([
    tiles(tract, zoom, x0, y0, w, h),
    tiles(land, zoom, x0, y0, w, h),
  ]);
  if (!ta.list.length) return null;
  const mine = new Set(
    places.map((p) => p.tract).filter((x): x is string => !!x),
  );
  const clips: string[] = [],
    landD: string[] = [],
    areaD: string[] = [],
    hotD: string[] = [];
  const clipOf = (prefix: string, t: Tile, size: number) => {
    const id = `${prefix}${t.x}_${t.y}`;
    clips.push(
      `<clipPath id="${id}"><rect x="${Math.round(t.x * size - x0)}" y="${Math.round(t.y * size - y0)}" width="${Math.ceil(size) + 1}" height="${Math.ceil(size) + 1}"/></clipPath>`,
    );
    return id;
  };
  for (const t of tl.list) {
    const d = paths(t, tl.size, x0, y0, w, h, () => true);
    if (d)
      landD.push(
        `<path clip-path="url(#${clipOf("l", t, tl.size)})" d="${d}"/>`,
      );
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
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs>${clips.join("")}</defs>` +
    `<rect width="${w}" height="${h}" fill="${P.water}"/>` +
    `<g fill="${P.land}" stroke="${P.coast}" stroke-width="1">${landD.join("")}</g>` +
    `<g fill="${P.neutral}" stroke="${P.water}" stroke-width="1">${areaD.join("")}</g>` +
    `<g fill="${P.selection}" fill-opacity="0.08" stroke="${P.selection}" stroke-width="1.5">${hotD.join("")}</g>` +
    `</svg>`;
  const k = 2 ** zoom;
  const pins = places.map((p) =>
    p.at
      ? ([worldX(p.at[0], 0) * k - x0, worldY(p.at[1], 0) * k - y0] as [
          number,
          number,
        ])
      : null,
  );
  const lat = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const per100 =
    (100 * 40075016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * k);
  const a = places[0]?.at,
    b = places[1]?.at;
  return {
    svg,
    w,
    h,
    pins,
    per100,
    zoom,
    meters: a && b ? meters(a, b) : null,
    center: [pts.reduce((s, p) => s + p[0], 0) / pts.length, lat],
  };
}
