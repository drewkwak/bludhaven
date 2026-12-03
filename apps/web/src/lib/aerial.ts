// The city's aerial photographs by year (catalog AERIALS) and the lot's tax photographs at the
// Municipal Archives (catalog TAX_PHOTOS): the tile math the Then view draws with, the paths the
// Worker passes through, and the archive links. Pure, so tests and the server share it.
import { AERIALS, TAX_PHOTOS } from "@bludhaven/catalog/live";

export const AERIAL_PATH = "/aerial";
/** The years shown, oldest first; the last one is "now". */
export const AERIAL_YEARS: readonly number[] = Object.keys(AERIALS.years)
  .map(Number)
  .sort((a, b) => a - b);
export const AERIAL_NOW = AERIAL_YEARS[AERIAL_YEARS.length - 1]!;
export const TILE = 256;
export const Z_MIN = 15;
export const Z_MAX = 20;

/** The city's box with a margin: tiles outside it are never asked for, so the Worker is no open proxy. */
const BOX = { w: -74.3, e: -73.65, s: 40.45, n: 40.95 };

/** A point's position in pixels on the whole world's map at zoom z (Web Mercator, 256-pixel tiles). */
export function worldPx(lon: number, lat: number, z: number): [number, number] {
  const size = TILE * 2 ** z;
  const r = (lat * Math.PI) / 180;
  return [((lon + 180) / 360) * size, ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * size];
}

/** Meters one pixel covers at zoom z and this latitude. */
export const metersPerPx = (lat: number, z: number) =>
  (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (TILE * 2 ** z);

export interface TileAt {
  x: number;
  y: number;
  /** Where the tile's top left sits in the box, in pixels. */
  left: number;
  top: number;
}

/** The tiles that cover a box `w` by `h` pixels centered on lon/lat at zoom z. */
export function tilesAround(lon: number, lat: number, z: number, w: number, h: number): TileAt[] {
  const [cx, cy] = worldPx(lon, lat, z);
  const x0 = cx - w / 2;
  const y0 = cy - h / 2;
  const out: TileAt[] = [];
  for (let ty = Math.floor(y0 / TILE); ty * TILE < y0 + h; ty++)
    for (let tx = Math.floor(x0 / TILE); tx * TILE < x0 + w; tx++)
      out.push({ x: tx, y: ty, left: Math.round(tx * TILE - x0), top: Math.round(ty * TILE - y0) });
  return out;
}

/** The path a tile is served at through this site. */
export const aerialUrl = (year: number, z: number, x: number, y: number) => `${AERIAL_PATH}/${year}/${z}/${x}/${y}`;

function tileInBox(z: number, x: number, y: number): boolean {
  const [w, n] = worldPx(BOX.w, BOX.n, z).map((v) => Math.floor(v / TILE));
  const [e, s] = worldPx(BOX.e, BOX.s, z).map((v) => Math.floor(v / TILE));
  return x >= w! && x <= e! && y >= n! && y <= s!;
}

/** "/1924/18/77196/98526" (after AERIAL_PATH) -> the upstream tile, or undefined for anything else. */
export function aerialUpstream(path: string): string | undefined {
  const m = /^\/(\d{4})\/(\d{1,2})\/(\d{1,7})\/(\d{1,7})$/.exec(path);
  if (!m) return undefined;
  const [year, z, x, y] = m.slice(1).map(Number) as [number, number, number, number];
  const service = AERIALS.years[year];
  if (!service || z < Z_MIN || z > Z_MAX || !tileInBox(z, x, y)) return undefined;
  return AERIALS.tile(service, z, y, x);
}

/**
 * The lot's tax photographs at the Municipal Archives, 1940s and 1980s. None for a condominium's
 * billing lot (7501 and up): those numbers came after both surveys.
 */
export function taxPhotoLinks(bbl: string): { y1940: string; y1980: string } | null {
  if (!/^[1-5]\d{9}$/.test(bbl)) return null;
  const b = bbl[0]!;
  const block = bbl.slice(1, 6);
  const lot = bbl.slice(6);
  if (Number(lot) >= 7501) return null;
  return {
    y1940: TAX_PHOTOS.search(TAX_PHOTOS.id1940(b, block, lot)),
    y1980: TAX_PHOTOS.search(TAX_PHOTOS.id1980(b, block, lot)),
  };
}
