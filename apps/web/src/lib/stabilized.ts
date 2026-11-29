// "Where are rent-stabilized units disappearing?" (usefulness Q39): stabilized units on each place's
// tax bills in the first and last years on file (the rentstab cubes), the largest losses first, by
// count and as a share of what the place had. Pure: the panel loads the cube.

export interface StabRow {
  id: string;
  first: number;
  last: number;
  lost: number;
  share: number;
}

/** Places that had at least `min` units in the first year, by units lost, then by share lost. */
export function stabLosses(
  ids: readonly string[],
  first: readonly (number | null)[],
  last: readonly (number | null)[],
  min = 100,
): StabRow[] {
  const rows: StabRow[] = [];
  ids.forEach((id, i) => {
    const a = first[i],
      b = last[i];
    if (a == null || b == null || a < min) return;
    rows.push({ id, first: a, last: b, lost: a - b, share: (a - b) / a });
  });
  return rows.sort(
    (x, y) => y.lost - x.lost || y.share - x.share || x.id.localeCompare(y.id),
  );
}
