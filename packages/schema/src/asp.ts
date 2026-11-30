// Alternate side parking (the `asp` set): every block side with a street cleaning sign, from DOT's
// Parking Regulation Locations and Signs (nfid-uabd), as the curb's rules and the signs' positions.
// Shared by the pipeline (writer) and the web app (reader).
//
// Published files: manifest `files.tiles` is a folder; each tile is `<tx>_<ty>.json` holding an
// AspTile. Tiles are 1 km squares on the frame of @bludhaven/schema/footprints, so a page reads at
// most four tiles to see every curb within 150 m. A block side lands in the tile of its first sign.
import { footXY } from "./footprints";

/** A tile's side, metres. */
export const ASP_TILE_M = 1000;

/** The tile holding a point. */
export function aspTileOf(lon: number, lat: number): [number, number] {
  const [x, y] = footXY(lon, lat);
  return [Math.floor(x / ASP_TILE_M), Math.floor(y / ASP_TILE_M)];
}
export const aspTileKey = (tx: number, ty: number) => `${tx}_${ty}`;

/** Every tile within `r` metres of a point (at most four for r ≤ half a tile). */
export function aspTilesNear(lon: number, lat: number, r: number): string[] {
  const [x, y] = footXY(lon, lat);
  const out: string[] = [];
  for (let tx = Math.floor((x - r) / ASP_TILE_M); tx <= Math.floor((x + r) / ASP_TILE_M); tx++)
    for (let ty = Math.floor((y - r) / ASP_TILE_M); ty <= Math.floor((y + r) / ASP_TILE_M); ty++)
      out.push(aspTileKey(tx, ty));
  return out;
}

/** Days of the week as bits, Sunday = 1 << 0 … Saturday = 1 << 6 (Date.getDay order). */
export type DayMask = number;

/** One no-parking window: [days, start, end], times in minutes after midnight (end may be 1440). */
export type AspRule = [days: DayMask, start: number, end: number];

/**
 * One block side: [DOT order number, borough digit (1 Manhattan … 5 Staten Island), the street it
 * is on, the cross street it runs from, the one it runs to, the side of the street (N, S, E or W),
 * its rules, the signs' positions as [lon, lat] to 5 decimals in the order DOT measured them].
 * A side with two sign designs (8:30-10AM on one stretch, 11:30AM-1PM on another) is two entries.
 */
export type AspSide = [
  order: string,
  boro: number,
  on: string,
  from: string,
  to: string,
  side: string,
  rules: AspRule[],
  signs: [number, number][],
];

export interface AspTile {
  v: 1;
  sides: AspSide[];
}

export interface AspIndex {
  v: 1;
  /** The day DOT's sign table was last updated (YYYY-MM-DD). */
  as_of: string;
  sides: number;
  signs: number;
  /** Sign texts the parser couldn't read, with how many signs carry each (left out of the tiles). */
  unread: [string, number][];
}
