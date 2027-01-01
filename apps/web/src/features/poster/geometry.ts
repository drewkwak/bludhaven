// The map picture's geometry and address, shared by the server (which draws it) and the stage
// (which places it under the camera). The picture covers the whole city at one zoom, in the same
// Web Mercator pixels MapLibre uses (512 px tiles), so the stage only has to offset it.

export const TILE_PX = 512;
/** Drawing units per CSS pixel: whole numbers in the SVG, half a pixel apart (finer measured no closer to the live map, and costs 25% more bytes). */
export const UNITS = 2;
/** Zooms the picture is drawn for. Outside this range the live map starts at once. */
export const POSTER_ZOOM: readonly [number, number] = [9, 11];

/**
 * The view the Skyline draws beside the guide. It is drawn only from the picture, so it has no turn
 * or tilt, and a position the picture can't draw (zoomed in past its range, as a cleared search can
 * leave the URL) is set aside: the guide then shows the whole city, not a blank map that can't move.
 */
export function skyView<S extends { z?: { zoom: number }; pitch?: number; bearing?: number }>(search: S): S {
  const out = { ...search };
  delete out.pitch;
  delete out.bearing;
  if (out.z && !(out.z.zoom >= POSTER_ZOOM[0] && out.z.zoom <= POSTER_ZOOM[1])) delete out.z;
  return out;
}

export const worldX = (lon: number, z: number) => ((lon + 180) / 360) * TILE_PX * 2 ** z;
export const worldY = (lat: number, z: number) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * TILE_PX * 2 ** z;
};

export interface Box {
  x0: number;
  y0: number;
  w: number;
  h: number;
}

/** The picture's box in world pixels at zoom z: the city's bounds and a margin, on whole pixels. */
export function posterBox(bounds: readonly [number, number, number, number], z: number): Box {
  const pad = 32;
  const x0 = Math.floor(worldX(bounds[0], z)) - pad;
  const y0 = Math.floor(worldY(bounds[3], z)) - pad;
  return { x0, y0, w: Math.ceil(worldX(bounds[2], z)) + pad - x0, h: Math.ceil(worldY(bounds[1], z)) + pad - y0 };
}

/** Where a point lands relative to the camera center, in CSS pixels. */
export const offsetOf = (lon: number, lat: number, center: readonly [number, number], z: number) =>
  [worldX(lon, z) - worldX(center[0], z), worldY(lat, z) - worldY(center[1], z)] as const;

export interface TileSet {
  /** Published tile path without the template, e.g. tiles/tract-2020.bff856e2 */
  path: string;
  /** The tile zoom MapLibre loads at the picture's zoom: floor(z), within the source's zooms. */
  tz: number;
}

export interface PosterParams {
  z: number;
  bounds: [number, number, number, number];
  area: TileSet;
  land: TileSet;
  ids: string;
  cur: string;
  base?: string;
  lens: "amount" | "change";
  breaks: number[];
  /** Borough lines on (the boro layer). */
  boro: boolean;
  /** The margin fade on (ADR 0019). */
  fade?: boolean;
  /** Every area in the neutral color, no textures: the plain city beside the guide (ADR 0027). */
  neutral?: boolean;
  /** Drawn in the light theme's palette. */
  light?: boolean;
}

export const tileSet = (t: { url: string; minzoom: number; maxzoom: number }, z: number): TileSet => ({
  path: t.url.replace(/\/\{z\}\/\{x\}\/\{y\}\.mvt$/, ""),
  tz: Math.min(t.maxzoom, Math.max(t.minzoom, Math.floor(z))),
});

/** Bump when the drawing changes, so pictures kept at the edge under the old drawing are not served. */
export const POSTER_VERSION = 3;

const PUB_PATH = /^(?!.*\.\.)[a-z0-9][a-z0-9_./-]*$/i;
const TILES_PATH = /^tiles\/[a-z0-9-]+\.[0-9a-f]{8}$/;
const num = (n: number) => String(Math.round(n * 1e4) / 1e4);

/** The picture's URL. Every part is a hashed published path or a number, so it never goes stale. */
export function posterSrc(p: PosterParams): string {
  const q = new URLSearchParams({
    v: String(POSTER_VERSION),
    z: p.z.toFixed(2),
    bb: p.bounds.map(num).join(","),
    a: `${p.area.path}@${p.area.tz}`,
    l: `${p.land.path}@${p.land.tz}`,
    ids: p.ids,
    c: p.cur,
    ...(p.base ? { f: p.base } : {}),
    lens: p.lens,
    br: p.breaks.map(num).join(","),
    ...(p.boro ? { bl: "1" } : {}),
    ...(p.fade ? { fd: "1" } : {}),
    ...(p.neutral ? { n: "1" } : {}),
    ...(p.light ? { t: "light" } : {}),
  });
  return `/poster.svg?${q}`;
}

export function parsePoster(q: URLSearchParams): PosterParams | undefined {
  const z = Number(q.get("z"));
  const bounds = (q.get("bb") ?? "").split(",").map(Number);
  const ts = (s: string | null): TileSet | undefined => {
    const [path, tz] = (s ?? "").split("@");
    return path && TILES_PATH.test(path) && /^\d{1,2}$/.test(tz ?? "") ? { path, tz: Number(tz) } : undefined;
  };
  const area = ts(q.get("a"));
  const land = ts(q.get("l"));
  const ids = q.get("ids") ?? "";
  const cur = q.get("c") ?? "";
  const base = q.get("f") ?? undefined;
  const lens = q.get("lens");
  const breaks = (q.get("br") ?? "").split(",").filter(Boolean).map(Number);
  if (!(z >= POSTER_ZOOM[0] && z <= POSTER_ZOOM[1]) || bounds.length !== 4 || bounds.some((b) => !Number.isFinite(b))) return undefined;
  if (!area || !land || Math.abs(area.tz - z) > 3 || Math.abs(land.tz - z) > 3) return undefined;
  if (![ids, cur, base ?? "x"].every((s) => PUB_PATH.test(s))) return undefined;
  if ((lens !== "amount" && lens !== "change") || breaks.length > 12 || breaks.some((b) => !Number.isFinite(b))) return undefined;
  const [w, s, e, n] = bounds as [number, number, number, number];
  if (!(w < e && s < n && e - w < 2 && n - s < 2)) return undefined;
  return { z, bounds: [w, s, e, n], area, land, ids, cur, ...(base ? { base } : {}), lens, breaks, boro: q.get("bl") === "1", ...(q.get("fd") === "1" ? { fade: true } : {}), ...(q.get("n") === "1" ? { neutral: true } : {}), ...(q.get("t") === "light" ? { light: true } : {}) };
}
