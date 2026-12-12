// Flood map shapes (the `floodmap` set): FEMA's flood zones, Hurricane Sandy's 2012 surge extent and
// the city's worst stormwater scenario, cut into cells so a page reads only the few around a place.
// Shared by the pipeline (writer) and the web app (reader).
//
// Published files: manifest `files.cells` is a folder; each cell is `<cx>_<cy>.json` holding a
// FloodCell. Cells are FLOOD_CELL degrees square from FLOOD_ORIGIN (about 850 m by 1,100 m in the
// city). A cell with no flooding of any kind is not written.
import { decodeDeltaRing, encodeDeltaRing, makeGrid } from "./spatial";

/** A cell's side, degrees. */
export const FLOOD_CELL = 0.01;
/** The cell grid's south-west corner, [lon, lat]: west and south of every borough. */
export const FLOOD_ORIGIN = [-74.3, 40.45] as const;
/** Coordinates are whole steps of this many degrees (about a meter), counted from the cell's corner. */
export const FLOOD_STEP = 1e-5;

const FLOOD_GRID = makeGrid({ size: [FLOOD_CELL, FLOOD_CELL], origin: FLOOD_ORIGIN });

/**
 * The kinds of shape, drawn in this order (the widest first, so the narrower ones stay visible):
 * rain       the stormwater maps' extreme downpour (3.66 in/hr) with 2080 sea levels, any depth
 * rain_deep  the same scenario's deep and contiguous flooding (a foot or more)
 * x500       FEMA's 0.2% annual chance (500-year) floodplain
 * a100       FEMA's 1% annual chance (100-year) zones: A, AE, AO, AH, V, VE
 * sandy      the area Hurricane Sandy's surge reached in 2012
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
export const floodCellOf = FLOOD_GRID.cellOf;
export const floodCellKey = FLOOD_GRID.key;
/** A cell's south-west corner, [lon, lat]. */
export const floodCellCorner = FLOOD_GRID.corner;
/** Every cell that a box (west, south, east, north) touches. */
export const floodCellsIn = FLOOD_GRID.keysIn;

/** A ring of [lon, lat] points as the cell's integer steps (see FloodPolygon). */
export const encodeRing = (ring: [number, number][], corner: [number, number]): number[] =>
  encodeDeltaRing(ring, corner, FLOOD_STEP);

/** The [lon, lat] points of an encoded ring. */
export const decodeRing = (ring: number[], corner: [number, number]): [number, number][] =>
  decodeDeltaRing(ring, corner, FLOOD_STEP);
