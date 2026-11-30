// Planned buildings for the building page's 3D and Sun views (the `planned` set, ADR 0025): new
// buildings the Department of Buildings has approved or permitted and that have not been finished,
// each as its tax lot's outline and the height in its filing. Shared by the pipeline (writer) and
// the web app (reader).
//
// Published files: manifest `files.tiles` is a folder; each tile is `<tx>_<ty>.json` holding a
// PlanTile. Tiles are squares of PLAN_TILE_CELLS × PLAN_TILE_CELLS footprint cells on the frame of
// @bludhaven/schema/footprints, so a page reads at most four tiles to see everything within 500 m.
// A building lands in the tile holding its outline's first vertex.
import { FOOT_CELL_M } from "./footprints";

/** A tile's side, in footprint cells (8 × 250 m = 2 km). */
export const PLAN_TILE_CELLS = 8;
export const PLAN_TILE_M = PLAN_TILE_CELLS * FOOT_CELL_M;

/** The tile holding a point of the footprint frame (metres). */
export const planTileOf = (x: number, y: number): [number, number] => [
  Math.floor(x / PLAN_TILE_M),
  Math.floor(y / PLAN_TILE_M),
];
export const planTileKey = (tx: number, ty: number) => `${tx}_${ty}`;

/** Every tile within `r` metres of a point (at most four for r ≤ half a tile). */
export function planTilesNear(x: number, y: number, r: number): [number, number][] {
  const [a, b] = planTileOf(x - r, y - r);
  const [c, d] = planTileOf(x + r, y + r);
  const out: [number, number][] = [];
  for (let tx = a; tx <= c; tx++) for (let ty = b; ty <= d; ty++) out.push([tx, ty]);
  return out;
}

/** Where a job stands: plans approved with no building permit yet, or permitted for the whole building. */
export type PlanStatus = "approved" | "permitted";

/**
 * One planned building: [DOB job number, BBL, permitted height above the curb in dm, stories,
 * status, the day it reached that status (YYYY-MM-DD), address or null, the footprint cell its rings
 * are stored against, rings]. Rings are the tax lot's outline as in FootRow (decimetres, delta
 * encoded from the cell's corner, outside counter-clockwise), decoded with decodeRing.
 */
export type PlanRow = [
  job: string,
  bbl: string,
  heightDm: number,
  stories: number,
  status: PlanStatus,
  since: string,
  address: string | null,
  cell: [number, number],
  rings: number[][],
];

export interface PlanTile {
  v: 1;
  /** The tile: [tx, ty]. */
  t: [number, number];
  b: PlanRow[];
}
