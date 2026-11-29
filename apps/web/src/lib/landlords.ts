// A landlord network's standing among all networks of 50 or more homes, from the landlords index
// (packages/pipeline/src/indexes/landlords.ts): its stats row and the quantiles of each measure.

/** The share of ranked networks with a lower rate, 0 to 100, from quantiles 0..100 (linear between). */
export function percentileOf(
  rate: number,
  q: readonly number[],
): number | null {
  if (q.length !== 101) return null;
  if (rate <= q[0]!) return 0;
  if (rate >= q[100]!) return 100;
  let p = 0;
  while (p < 100 && q[p + 1]! <= rate) p++;
  const lo = q[p]!,
    hi = q[p + 1]!;
  return Math.round(p + (hi > lo ? (rate - lo) / (hi - lo) : 0));
}

export interface Standing {
  homes: number;
  lots: number;
  count: number;
  per100: number;
  pct: number | null;
  ranked: boolean;
  median: number | null;
}

/** One measure's standing from a stats row ([homes, lots, ...counts in `measures` order]). */
export function standingOf(
  row: readonly number[] | undefined,
  measures: readonly string[],
  measure: string,
  q: readonly number[] | undefined,
  minHomes: number,
): Standing | null {
  const i = measures.indexOf(measure);
  if (!row || i < 0) return null;
  const [homes = 0, lots = 0] = row,
    count = row[2 + i] ?? 0;
  const per100 = homes > 0 ? Math.round((count / homes) * 10000) / 100 : 0;
  const ranked = homes >= minHomes;
  return {
    homes,
    lots,
    count,
    per100,
    ranked,
    pct: ranked && q ? percentileOf(per100, q) : null,
    median: q?.length === 101 ? q[50]! : null,
  };
}
