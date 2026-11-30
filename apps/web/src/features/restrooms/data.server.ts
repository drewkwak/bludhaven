// The nearest public restroom to a point, from the restrooms set (one file, kept in the isolate:
// it never changes under one manifest). Server only: a page gets the one row, not the list.
import { nearestRestrooms, type RestroomRow, type RestroomSet } from "@bludhaven/schema/restrooms";
import { immutable, json, manifest } from "../dossier/data.server";

/** How far a building looks for one, metres: past this a walk isn't the answer. */
export const RESTROOM_REACH_M = 2000;

export interface RestroomNear {
  row: RestroomRow;
  /** Straight-line metres. */
  m: number;
}

/** The nearest restroom the city lists as open, or null (no set, or none within reach). */
export async function restroomNear(lon: number, lat: number): Promise<RestroomNear | null> {
  const path = (await manifest("restrooms").catch(() => undefined))?.files?.set;
  if (!path) return null;
  const set = await immutable(path, () => json<RestroomSet>(path));
  const hit = set ? nearestRestrooms(set.rows, [lon, lat], 1, RESTROOM_REACH_M)[0] : undefined;
  return hit ? { row: set!.rows[hit.i]!, m: hit.m } : null;
}
