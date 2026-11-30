// A place whose count was capped (the flood cap in cubes/points/build.ts: one spot, such as a
// station house, booking thousands of records) stands out for that office, not for the place, and
// its count is the capped one. Those place-years are left out of that measure's standouts.
import type { StandoutLevel } from "@bludhaven/schema";

/** A capped spot as the manifest lists it (headline.floods.cells). */
export interface CappedCell {
  year: number;
  tract?: string;
  nta?: string;
  zip?: string;
}

/** The place ids at a level that had a capped spot in a year. */
export const cappedPlaces = (cells: readonly CappedCell[] | undefined, level: StandoutLevel, year: number) =>
  new Set((cells ?? []).flatMap((c) => (c.year === year && c[level] ? [c[level]!] : [])));

/** The values without the places that had a capped spot that year. */
export function withoutCapped<V>(
  values: Map<string, V>,
  cells: readonly CappedCell[] | undefined,
  level: StandoutLevel,
  year: number,
) {
  const out = cappedPlaces(cells, level, year);
  if (!out.size) return values;
  return new Map([...values].filter(([id]) => !out.has(id)));
}
