// "Do evictions track rent increases?" (usefulness Q40): any count by neighborhood, per 1,000 homes,
// against the neighborhood's rent change (its typical tract, after inflation), as a rank correlation
// with its interval and the places furthest off the pattern. Pure: the panel loads the cubes.
import { spearman } from "./join";
import { isResidentialNta } from "./view";

export interface RelatePair {
  id: string;
  a: number;
  b: number;
}

/** Below this many homes a rate per 1,000 homes swings on a handful of records. */
export const MIN_HOMES = 500;

/**
 * Pairs of (records per 1,000 homes, rent change %) for residential neighborhoods with enough homes,
 * both values known. `counts` is records summed over the years asked; `rent` the change per NTA.
 */
export function relatePairs(
  counts: ReadonlyMap<string, number>,
  homes: ReadonlyMap<string, number>,
  rent: ReadonlyMap<string, number>,
  minHomes = MIN_HOMES,
): RelatePair[] {
  const out: RelatePair[] = [];
  for (const [id, chg] of rent) {
    const h = homes.get(id),
      n = counts.get(id);
    if (!isResidentialNta(id) || h == null || h < minHomes || n == null || !Number.isFinite(chg)) continue;
    out.push({ id, a: (n * 1000) / h, b: chg });
  }
  return out.sort((p, q) => p.id.localeCompare(q.id));
}

/** Each value's place among the others, 0 (lowest) to 1 (highest); ties share the middle. */
export function percentRanks(xs: readonly number[]): number[] {
  const idx = xs.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  const out: number[] = Array.from({ length: xs.length }, () => 0);
  const n = xs.length;
  for (let i = 0; i < n;) {
    let j = i;
    while (j + 1 < n && idx[j + 1]![0] === idx[i]![0]) j++;
    const r = n > 1 ? (i + j) / 2 / (n - 1) : 0.5;
    for (let k = i; k <= j; k++) out[idx[k]![1]] = r;
    i = j + 1;
  }
  return out;
}

export const rhoOf = (pairs: readonly RelatePair[]) =>
  spearman(
    pairs.map((p) => p.a),
    pairs.map((p) => p.b),
  );
