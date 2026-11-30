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

// Corners: where two streets meet, for "1st Ave & E 17th St" (QA-239). The city's address search
// finds house numbers, not corners, so the set keeps each pair of streets its signs measure from.
// Published as `files.corners`, a folder of ASP_CORNER_SHARDS files `<n>.json`, each an AspCorners.

export const ASP_CORNER_SHARDS = 32;

/** Street names as words, both ways: "W 186th St" and "WEST 186 STREET" → "WEST 186 STREET". */
export function streetKey(name: string): string {
  const w = name
    .toUpperCase()
    .replace(/[.,'’]/g, "")
    .replace(/\b(\d+)(?:ST|ND|RD|TH)\b/g, "$1")
    .split(/[\s-]+/)
    .filter((x) => x && x !== "THE");
  const out = w.map((x, i) => {
    const last = i === w.length - 1;
    if (ORDINAL[x]) return ORDINAL[x];
    if (x === "ST" || x === "STR") return last && i > 0 ? "STREET" : "SAINT";
    // A single letter leads a name ("E 17 St", "B 70 St") but is the name after it ("Avenue N").
    if (i === 0 && !last && LEAD[x]) return LEAD[x];
    return (i > 0 && TYPE[x]) || x;
  });
  const s = out.join(" ");
  return ALIAS[s] ?? s;
}

const ORDINAL: Record<string, string> = {
  FIRST: "1",
  SECOND: "2",
  THIRD: "3",
  FOURTH: "4",
  FIFTH: "5",
  SIXTH: "6",
  SEVENTH: "7",
  EIGHTH: "8",
  NINTH: "9",
  TENTH: "10",
  ELEVENTH: "11",
  TWELFTH: "12",
};
const LEAD: Record<string, string> = { E: "EAST", W: "WEST", N: "NORTH", S: "SOUTH", B: "BEACH" };
const TYPE: Record<string, string> = {
  AVE: "AVENUE",
  AV: "AVENUE",
  PL: "PLACE",
  BLVD: "BOULEVARD",
  RD: "ROAD",
  PKWY: "PARKWAY",
  DR: "DRIVE",
  LN: "LANE",
  CT: "COURT",
  TER: "TERRACE",
  TERR: "TERRACE",
  HWY: "HIGHWAY",
  SQ: "SQUARE",
};
const ALIAS: Record<string, string> = {
  "AVENUE OF AMERICAS": "6 AVENUE",
  "AVENUE OF THE AMERICAS": "6 AVENUE",
  "MALCOLM X BOULEVARD": "LENOX AVENUE",
  "ADAM CLAYTON POWELL JR BOULEVARD": "7 AVENUE",
  "FREDERICK DOUGLASS BOULEVARD": "8 AVENUE",
};

/** The key of a pair of streets, either order. */
export function cornerKey(a: string, b: string): string {
  const [x, y] = [streetKey(a), streetKey(b)].sort();
  return `${x}|${y}`;
}

/** The shard file a corner key is in. */
export function cornerShard(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return (h >>> 0) % ASP_CORNER_SHARDS;
}

/** Corner key → where it is in each borough that has it: [borough digit, lon, lat]. */
export type AspCorners = Record<string, [boro: number, lon: number, lat: number][]>;
