// "How has Bushwick changed since 2010?" (usefulness Q19): for each yearly count a place has, how
// its records moved from the start of a span to the end against the city's. Each end is the mean of
// two full years, so one odd year doesn't set the story. A dataset leads when the place's change
// strays furthest from the city's (the ratio of the two, on a log scale), so a borough-wide rise
// doesn't read as the neighborhood's. Pure: the panel loads the cubes.

export interface Series { years: number[]; place: (number | null)[]; city: (number | null)[] }
export interface Moved {
  ds: string;
  from: number;
  to: number;
  /** Mean records a year at each end, the place's and the city's. */
  p0: number; p1: number; c0: number; c1: number;
  /** Percent changes, and the place's against the city's as a ratio (2 = it doubled relative to the city). */
  pc: number; cc: number; rel: number;
}

const mean = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null); return v.length === xs.length && v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };

/**
 * One dataset's change over [from, last full year]. Undefined when either end has fewer than `min`
 * records a year at the place, or the series starts after `from` + 2 (the span would be someone else's).
 */
export function moved(ds: string, s: Series, from: number, lastFull: number, min = 10): Moved | undefined {
  const ix = (y: number) => s.years.indexOf(y);
  const first = s.years.find((y, i) => y >= from && s.city[i] != null && s.city[i]! > 0);
  if (first == null || first > from + 2 || lastFull - first < 5) return undefined;
  const a = [ix(first), ix(first + 1)], b = [ix(lastFull - 1), ix(lastFull)];
  if ([...a, ...b].some((i) => i < 0)) return undefined;
  const p0 = mean(a.map((i) => s.place[i] ?? null)), p1 = mean(b.map((i) => s.place[i] ?? null));
  const c0 = mean(a.map((i) => s.city[i] ?? null)), c1 = mean(b.map((i) => s.city[i] ?? null));
  if (p0 == null || p1 == null || c0 == null || c1 == null || !c0 || !c1 || Math.max(p0, p1) < min || Math.min(p0, p1) <= 0) return undefined;
  return { ds, from: first, to: lastFull, p0, p1, c0, c1, pc: (p1 / p0 - 1) * 100, cc: (c1 / c0 - 1) * 100, rel: (p1 / p0) / (c1 / c0) };
}

/** The datasets whose change strays furthest from the city's, at least `minRel`× either way. */
export function mostMoved(xs: readonly (Moved | undefined)[], max = 10, minRel = 1.25): Moved[] {
  return xs.filter((x): x is Moved => !!x && Math.abs(Math.log(x.rel)) >= Math.log(minRel))
    .sort((a, b) => Math.abs(Math.log(b.rel)) - Math.abs(Math.log(a.rel)) || a.ds.localeCompare(b.ds))
    .slice(0, max);
}
