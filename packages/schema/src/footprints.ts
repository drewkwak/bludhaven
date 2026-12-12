// Building footprints for the building page's 3D view (the `footprints` set, ADR 0022). Every
// building in the city is cut into square cells of FOOT_CELL_M metres on a flat local frame, so a
// page reads the few cells around its lot and nothing else. Shared by the pipeline (writer) and the
// web app (reader).
//
// Published files: manifest `files.cells` is a folder; each cell is `<ix>_<iy>.json` holding a
// FootCell. A building lands in the cell holding its first vertex, so each is written once.
import { decodeDeltaRing, encodeDeltaRing, makeGrid } from "./spatial";

/** Metres per degree, taken at latitude 40.7 (WGS 84): a building's shape stays true to well under a decimetre anywhere in the city. */
export const FOOT_M_PER_DEG = { x: 84_421, y: 111_035 } as const;
/** The local frame's origin, south-west of the city, so every cell index is positive. */
export const FOOT_LON0 = -74.3;
export const FOOT_LAT0 = 40.45;
/** A cell's side, in metres. */
export const FOOT_CELL_M = 250;
/** Coordinates and heights are stored in decimetres. */
export const FOOT_UNIT_M = 0.1;

const FOOT_GRID = makeGrid({ size: [FOOT_CELL_M, FOOT_CELL_M] });

/** [x, y] metres east and north of the frame's origin. */
export function footXY(lon: number, lat: number): [number, number] {
  return [(lon - FOOT_LON0) * FOOT_M_PER_DEG.x, (lat - FOOT_LAT0) * FOOT_M_PER_DEG.y];
}

/** The cell holding a point of the local frame. */
export const footCellOf = FOOT_GRID.cellOf;
export const footCellKey = FOOT_GRID.key;

/**
 * One building: [BBL (the tax lot PLUTO uses, so a condominium's billing lot) or null, roof height
 * above the ground in dm, ground elevation in dm above NAVD 88, rings]. The first ring is the outside,
 * any others are courtyards. A ring is [x0, y0, dx1, dy1, ...] in dm: the first vertex from the cell's
 * corner, each next one from the vertex before it, without repeating the first at the end.
 */
export type FootRow = [bbl: string | null, roofDm: number, groundDm: number, rings: number[][]];

export interface FootCell {
  v: 1;
  /** The cell: [ix, iy]. Its corner is (ix, iy) × FOOT_CELL_M metres. */
  c: [number, number];
  b: FootRow[];
}

/** A ring as metres in the local frame. */
export const decodeRing = (r: readonly number[], c: readonly [number, number]): [number, number][] =>
  decodeDeltaRing(r, FOOT_GRID.corner(c[0], c[1]), FOOT_UNIT_M);

/** Metres in the local frame as a stored ring. Vertices that round onto the one before, and a closing vertex that repeats the first, are dropped. */
export const encodeRing = (pts: readonly (readonly [number, number])[], c: readonly [number, number]): number[] =>
  encodeDeltaRing(pts, FOOT_GRID.corner(c[0], c[1]), FOOT_UNIT_M, true);
