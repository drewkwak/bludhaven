// The nearest public restroom to a point, from the restrooms set (the point's area file, or the
// whole list; kept in the isolate: neither changes under one manifest). Server only: a page gets
// the one row, not the list.
import { nearestRestrooms, type RestroomRow, type RestroomSet } from "@bludhaven/schema/restrooms";
import { AREA_REACH } from "@bludhaven/schema/areas";
import { areaRows, immutable, json, manifest } from "../dossier/data.server";

/** How far a building looks for one, metres: past this a walk isn't the answer. */
export const RESTROOM_REACH_M = AREA_REACH.restrooms;

export interface RestroomNear {
  row: RestroomRow;
  /** Straight-line metres. */
  m: number;
}

/** The nearest restroom the city lists as open, or null (no set, or none within reach). */
export async function restroomNear(lon: number, lat: number): Promise<RestroomNear | null> {
  const files = (await manifest("restrooms").catch(() => undefined))?.files;
  // This address's area file when the set has them (a few KB), else the whole list.
  let rows = await areaRows<RestroomRow>(files?.areas, lon, lat, RESTROOM_REACH_M);
  if (!rows) {
    const path = files?.set;
    if (!path) return null;
    rows = (await immutable(path, () => json<RestroomSet>(path)))?.rows ?? null;
  }
  const hit = rows ? nearestRestrooms(rows, [lon, lat], 1, RESTROOM_REACH_M)[0] : undefined;
  return hit ? { row: rows![hit.i]!, m: hit.m } : null;
}
