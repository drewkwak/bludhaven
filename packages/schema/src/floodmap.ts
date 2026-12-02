// Flood map shapes (the `floodmap` set): FEMA's flood zones, Hurricane Sandy's 2012 surge extent and
// the city's worst stormwater scenario, cut into cells so a page reads only the few around a place.
// Shared by the pipeline (writer) and the web app (reader).
//
// Published files: manifest `files.cells` is a folder; each cell is `<cx>_<cy>.json` holding a
// FloodCell. Cells are FLOOD_CELL degrees square from FLOOD_ORIGIN (about 850 m by 1,100 m in the
// city). A cell with no flooding of any kind is not written.

/** A cell's side, degrees. */
export const FLOOD_CELL = 0.01;
/** The cell grid's south-west corner, [lon, lat]: west and south of every borough. */
export const FLOOD_ORIGIN = [-74.3, 40.45] as const;
/** Coordinates are whole steps of this many degrees (about a meter), counted from the cell's corner. */
export const FLOOD_STEP = 1e-5;

/**
 * The kinds of shape, drawn in this order (the widest first, so the narrower ones stay visible):
 * rain   the stormwater maps' extreme downpour (3.66 in/hr) with 2080 sea levels, any depth
 * rain_deep  the same scenario's deep and contiguous flooding (a foot or more)
 * x500   FEMA's 0.2% annual chance (500-year) floodplain
 * a100   FEMA's 1% annual chance (100-year) zones: A, AE, AO, AH, V, VE
 * sandy  the area Hurricane Sandy's surge reached in 2012
 */
export const FLOOD_KINDS = ["rain", "rain_deep", "x500", "a100", "sandy"] as const;
export type FloodKind = (typeof FLOOD_KINDS)[number];

/**
 * One polygon: its rings (the outer first, then holes), each a flat list of integers. The first
 * pair is the ring's first point in FLOOD_STEPs from the cell's south-west corner; every later
 * pair is the step from the point before.
 */
export type FloodPolygon = number[][];

export interface FloodCell {
  v: 1;
  /** The polygons of each kind found in the cell, clipped to it. */
  kinds: Partial<Record<FloodKind, FloodPolygon[]>>;
}

export interface FloodIndex {
  v: 1;
  /** Each source's own date. */
  as_of: { fema: string; sandy: string; storm: string };
  /** Cells written. */
  cells: number;
}

/** The cell holding a point. */
export function floodCellOf(lon: number, lat: number): [number, number] {
  return [Math.floor((lon - FLOOD_ORIGIN[0]) / FLOOD_CELL), Math.floor((lat - FLOOD_ORIGIN[1]) / FLOOD_CELL)];
}
export const floodCellKey = (cx: number, cy: number) => `${cx}_${cy}`;
/** A cell's south-west corner, [lon, lat]. */
export const floodCellCorner = (cx: number, cy: number): [number, number] => [
  FLOOD_ORIGIN[0] + cx * FLOOD_CELL,
  FLOOD_ORIGIN[1] + cy * FLOOD_CELL,
];

/** Every cell that a box (west, south, east, north) touches. */
export function floodCellsIn(w: number, s: number, e: number, n: number): string[] {
  const [x0, y0] = floodCellOf(w, s),
    [x1, y1] = floodCellOf(e, n);
  const out: string[] = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.push(floodCellKey(x, y));
  return out;
}

/** A ring of [lon, lat] points as the cell's integer steps (see FloodPolygon). */
export function encodeRing(ring: [number, number][], corner: [number, number]): number[] {
  const out: number[] = [];
  let px = 0,
    py = 0;
  for (const [lon, lat] of ring) {
    const x = Math.round((lon - corner[0]) / FLOOD_STEP),
      y = Math.round((lat - corner[1]) / FLOOD_STEP);
    // A point that rounds onto the one before adds nothing.
    if (out.length && x === px && y === py) continue;
    out.push(x - px, y - py);
    px = x;
    py = y;
  }
  return out;
}

/** The [lon, lat] points of an encoded ring. */
export function decodeRing(ring: number[], corner: [number, number]): [number, number][] {
  const out: [number, number][] = [];
  let x = 0,
    y = 0;
  for (let i = 0; i + 1 < ring.length; i += 2) {
    x += ring[i]!;
    y += ring[i + 1]!;
    out.push([corner[0] + x * FLOOD_STEP, corner[1] + y * FLOOD_STEP]);
  }
  return out;
}
