// How long 311 takes to close (usefulness Q48): the 311x cubes carry, per place and year, requests
// closed and the whole days those requests stayed open, so average days to close = days_open / closed.
// Pure: the panel loads the two cubes and passes their values here.

export interface ResponseRow {
  id: string;
  days: number;
  closed: number;
}

/** Average days to close per place, slowest first; places with fewer than `minClosed` closed requests are left out. */
export function responseTimes(
  ids: readonly string[],
  closed: readonly (number | null)[],
  daysOpen: readonly (number | null)[],
  minClosed = 200,
): ResponseRow[] {
  const out: ResponseRow[] = [];
  ids.forEach((id, i) => {
    const c = closed[i],
      d = daysOpen[i];
    if (c == null || d == null || c < minClosed) return;
    out.push({ id, days: Math.round((d / c) * 10) / 10, closed: c });
  });
  return out.sort((a, b) => b.days - a.days || b.closed - a.closed);
}

/** The citywide average over the same places. */
export const cityDays = (rows: readonly ResponseRow[]) => {
  const c = rows.reduce((a, r) => a + r.closed, 0);
  return c
    ? Math.round((rows.reduce((a, r) => a + r.days * r.closed, 0) / c) * 10) /
        10
    : null;
};
