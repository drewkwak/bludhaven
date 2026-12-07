// "Where are rent-stabilized units disappearing?" (usefulness Q39): stabilized units on each place's
// tax bills in the first and last years on file (the rentstab cubes), the largest losses first, by
// count and as a share of what the place had. Pure: the panel loads the cube.
import type { EntityRef } from "@bludhaven/schema";
import { BORO_OF_FIPS } from "./monthly";

export interface StabRow { id: string; first: number; last: number; lost: number; share: number }

/** Places that had at least `min` units in the first year, by units lost, then by share lost. */
export function stabLosses(ids: readonly string[], first: readonly (number | null)[], last: readonly (number | null)[], min = 100): StabRow[] {
  const rows: StabRow[] = [];
  ids.forEach((id, i) => {
    const a = first[i], b = last[i];
    if (a == null || b == null || a < min) return;
    rows.push({ id, first: a, last: b, lost: a - b, share: (a - b) / a });
  });
  return rows.sort((x, y) => y.lost - x.lost || y.share - x.share || x.id.localeCompare(y.id));
}

/** The neighborhood ids a place covers: all of them for the city, a borough's by its prefix, or those named. */
export function stabScope(ids: readonly string[], at: readonly EntityRef[]): string[] {
  const e = at[0];
  if (e?.kind === "borough") return ids.filter((id) => id.startsWith(BORO_OF_FIPS[e.id] ?? "--"));
  if (e?.kind === "nta") return ids.filter((id) => at.some((x) => x.id === id));
  return [...ids];
}
