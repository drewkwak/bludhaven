// Shared Web Mercator poster geometry and URL codec for server drawing and client placement.
export const TILE_PX = 512;
export const UNITS = 2;
export const POSTER_ZOOM: readonly [number, number] = [9, 11];
export const POSTER_VERSION = 3;

export const worldX = (lon: number, z: number) => ((lon + 180) / 360) * TILE_PX * 2 ** z;
export const worldY = (lat: number, z: number) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * TILE_PX * 2 ** z;
};

export interface Box { x0: number; y0: number; w: number; h: number; }
export interface TileSet { path: string; tz: number; }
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
  boro: boolean;
  fade?: boolean;
  neutral?: boolean;
  light?: boolean;
}

export function posterBox(bounds: readonly [number, number, number, number], z: number): Box {
  const pad = 32, x0 = Math.floor(worldX(bounds[0], z)) - pad, y0 = Math.floor(worldY(bounds[3], z)) - pad;
  return { x0, y0, w: Math.ceil(worldX(bounds[2], z)) + pad - x0, h: Math.ceil(worldY(bounds[1], z)) + pad - y0 };
}

export const offsetOf = (lon: number, lat: number, center: readonly [number, number], z: number) =>
  [worldX(lon, z) - worldX(center[0], z), worldY(lat, z) - worldY(center[1], z)] as const;

export const tileSet = (t: { url: string; minzoom: number; maxzoom: number }, z: number): TileSet => ({
  path: t.url.replace(/\/\{z\}\/\{x\}\/\{y\}\.mvt$/, ""),
  tz: Math.min(t.maxzoom, Math.max(t.minzoom, Math.floor(z))),
});

const PUB_PATH = /^(?!.*\.\.)[a-z0-9][a-z0-9_./-]*$/i;
const TILES_PATH = /^tiles\/[a-z0-9-]+\.[0-9a-f]{8}$/;
const num = (n: number) => String(Math.round(n * 1e4) / 1e4);

export function posterSrc(p: PosterParams): string {
  const q = new URLSearchParams({
    v: String(POSTER_VERSION), z: p.z.toFixed(2), bb: p.bounds.map(num).join(","),
    a: `${p.area.path}@${p.area.tz}`, l: `${p.land.path}@${p.land.tz}`,
    ids: p.ids, c: p.cur, ...(p.base ? { f: p.base } : {}), lens: p.lens, br: p.breaks.map(num).join(","),
    ...(p.boro ? { bl: "1" } : {}), ...(p.fade ? { fd: "1" } : {}), ...(p.neutral ? { n: "1" } : {}), ...(p.light ? { t: "light" } : {}),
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
  const area = ts(q.get("a")), land = ts(q.get("l"));
  const ids = q.get("ids") ?? "", cur = q.get("c") ?? "", base = q.get("f") ?? undefined, lens = q.get("lens");
  const breaks = (q.get("br") ?? "").split(",").filter(Boolean).map(Number);
  if (!(z >= POSTER_ZOOM[0] && z <= POSTER_ZOOM[1]) || bounds.length !== 4 || bounds.some((b) => !Number.isFinite(b))) return undefined;
  if (!area || !land || Math.abs(area.tz - z) > 3 || Math.abs(land.tz - z) > 3) return undefined;
  if (![ids, cur, base ?? "x"].every((s) => PUB_PATH.test(s))) return undefined;
  if ((lens !== "amount" && lens !== "change") || breaks.length > 12 || breaks.some((b) => !Number.isFinite(b))) return undefined;
  const [w, s, e, n] = bounds as [number, number, number, number];
  if (!(w < e && s < n && e - w < 2 && n - s < 2)) return undefined;
  return { z, bounds: [w, s, e, n], area, land, ids, cur, ...(base ? { base } : {}), lens, breaks, boro: q.get("bl") === "1", ...(q.get("fd") === "1" ? { fade: true } : {}), ...(q.get("n") === "1" ? { neutral: true } : {}), ...(q.get("t") === "light" ? { light: true } : {}) };
}
