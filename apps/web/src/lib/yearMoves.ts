// "What's unusual about my neighborhood right now?" (usefulness Q46): beyond the standouts (levels),
// the counts that moved most in the latest year, against the city's own move in the same dataset, so
// a citywide change in reporting doesn't read as news about the place. Pure.
import { clear } from "./monthly";

export interface YearMove { ds: string; year: number; prev: number; n: number; pct: number; city: number | null; rel: number }

/** Clear one-year changes (Poisson), at least `min` records across both years. */
export function yearCandidates(items: readonly { ds: string; year: number | null; n: number; prev: number | null }[], latest: number, min = 20) {
  return items.filter((x) => x.year === latest && x.prev != null && x.prev > 0 && x.n + x.prev >= min && clear(x.prev, x.n))
    .sort((a, b) => Math.abs(Math.log(b.n / b.prev!)) - Math.abs(Math.log(a.n / a.prev!)));
}

/** Against the city's change: kept when the place moved at least `minRel` times more (or less) than the city, largest first. */
export function yearMoves(xs: readonly { ds: string; year: number | null; n: number; prev: number | null }[], cityPct: (ds: string) => number | null, max = 4, minRel = 1.25): YearMove[] {
  const out: YearMove[] = [];
  for (const x of xs) {
    const city = cityPct(x.ds);
    const rel = (x.n / x.prev!) / (city != null ? 1 + city / 100 : 1);
    if (Math.abs(Math.log(rel)) < Math.log(minRel)) continue;
    out.push({ ds: x.ds, year: x.year!, prev: x.prev!, n: x.n, pct: (x.n / x.prev! - 1) * 100, city, rel });
  }
  return out.sort((a, b) => Math.abs(Math.log(b.rel)) - Math.abs(Math.log(a.rel))).slice(0, max);
}

/** The year most values share (the latest on a tie); 0 when none. */
export function modeYear(years: readonly (number | null)[]): number {
  const n = new Map<number, number>();
  for (const y of years) if (y) n.set(y, (n.get(y) ?? 0) + 1);
  let best = 0, c = 0;
  for (const [y, k] of n) if (k > c || (k === c && y > best)) { best = y; c = k; }
  return best;
}
