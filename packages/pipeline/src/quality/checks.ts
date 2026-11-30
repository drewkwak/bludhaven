// The checks behind `bun pipeline quality` (C13, ADR 0019), as pure functions over numbers, so
// each threshold has a test. run.ts feeds them every published cube and writes what they return.
// Every threshold has its reason beside it; a false positive costs one area its rank, never its value.
import { cvOf, PLACEMENT_SHIFT, QUALITY_CV_MAX, type Placement, type QualityBreak } from "@bludhaven/schema";

export interface AreaValue { i: number; v: number }

/**
 * Values the Census uses for "missing" (annotation codes in place of an estimate). Runs of nines
 * are not on the list: summed counts and prices land on 9,999 or $999,999 honestly.
 */
export const CENSUS_SENTINELS = [-666666666, -999999999, -888888888, -555555555, -333333333, -222222222] as const;
/** Years that mean "unknown date" (1900-01-01, 1901, 9999-12-31) or are typos far in the future. */
export const sentinelYear = (y: number, now: number) => y < 1902 || y > now + 1;

/**
 * A cap: at least 3 areas (and 0.5% of them) share the exact maximum, and no other single value
 * is that common near the top. Real distributions of medians and sums almost never tie at their
 * maximum; capped ones ("$3,500+") always do. Small counts tie everywhere, so the value must be 50+.
 */
export function detectCap(values: readonly number[], side: "top" | "bottom" = "top"): { at: number; share: number } | undefined {
  const vs = values.filter((v) => Number.isFinite(v) && (side === "top" || v > 0));
  if (vs.length < 50) return undefined;
  const at = side === "top" ? Math.max(...vs) : Math.min(...vs);
  if (at < 50) return undefined;
  const n = vs.filter((v) => v === at).length;
  if (n < 3 || n < 0.005 * vs.length) return undefined;
  // The next most common value in the top (or bottom) tenth must be rarer than the cap.
  const sorted = [...vs].sort((a, b) => (side === "top" ? b - a : a - b));
  const tail = sorted.slice(0, Math.max(n + 1, Math.ceil(sorted.length / 10))).filter((v) => v !== at);
  const freq = new Map<number, number>();
  for (const v of tail) freq.set(v, (freq.get(v) ?? 0) + 1);
  const next = Math.max(0, ...freq.values());
  return n > 2 * next ? { at, share: Math.round((n / vs.length) * 1000) / 1000 } : undefined;
}

/** Areas whose survey estimate is too uncertain to rank: CV over 30% (ACS guidance). */
export function unreliableAreas(value: readonly (number | null)[], moe: readonly (number | null)[], skip: (i: number) => boolean = () => false): Set<number> {
  const out = new Set<number>();
  value.forEach((v, i) => {
    if (skip(i)) return;
    const cv = cvOf(v, moe[i]);
    if (cv != null && cv > QUALITY_CV_MAX) out.add(i);
  });
  return out;
}

/**
 * Pileups in a count: one area holding 25% or more of the city's records while 50+ areas have some,
 * or ten times the next area with 1,000+ records. That is a default point (City Hall, a borough
 * centroid), an office address standing in for many places, or one impossible record (a bedbug
 * filing for 415,000 units). Peeled up to three times. Registers with a few dozen places are left
 * alone: a wholesale market in Hunts Point is where the markets are.
 */
export function pileups(rows: readonly AreaValue[]): number[] {
  const live = rows.filter((r) => r.v > 0).sort((a, b) => b.v - a.v);
  const out: number[] = [];
  while (out.length < 3 && live.length >= 50) {
    const total = live.reduce((s, r) => s + r.v, 0);
    const [a, b] = live;
    if (total < 200 || a!.v < 100) break;
    if (a!.v / total >= 0.25 || (a!.v >= 1000 && a!.v >= 10 * b!.v)) {
      out.push(a!.i);
      live.shift();
    } else break;
  }
  return out;
}

/**
 * Extreme values in a median (a price, an energy intensity): 50 times the median area. A sale of
 * a hundred lots that lists the whole price on each, or a unit typed in the wrong scale.
 */
export function extremeMedians(rows: readonly AreaValue[], factor = 50): number[] {
  const vs = rows.map((r) => r.v).filter((v) => v > 0).sort((a, b) => a - b);
  if (vs.length < 20) return [];
  const med = vs[Math.floor(vs.length / 2)]!;
  return rows.filter((r) => r.v > factor * med).map((r) => r.i);
}

/**
 * One-off bursts that would top a rank: an area's year at ten times its own median of its other
 * years, 50 times the typical area that year, 200+ records and 5% or more of the city's total.
 * One sweep, one building's typo; real change does not arrive in a single year and leave. Lumpy
 * records (inspections in sweeps, permits) stay below the 5% bar. Needs three other years to judge.
 */
export function spikes(years: readonly number[], byYear: readonly (readonly number[])[], nAreas: number): { year: number; i: number }[] {
  const out: { year: number; i: number }[] = [];
  const totals = byYear.map((vs) => vs.reduce((s, v) => s + v, 0));
  const typical = byYear.map((vs) => {
    const s = vs.filter((v) => v > 0).sort((a, b) => a - b);
    return s.length ? s[Math.floor(s.length / 2)]! : 0;
  });
  for (let i = 0; i < nAreas; i++) {
    for (let k = 0; k < years.length; k++) {
      const v = byYear[k]![i]!;
      if (v < 200 || v < 50 * typical[k]! || v < 0.05 * totals[k]!) continue;
      const others = byYear.filter((_, j) => j !== k).map((vs) => vs[i]!).sort((a, b) => a - b);
      if (others.length < 3) continue;
      const own = others[Math.floor(others.length / 2)]!;
      if (v >= 10 * Math.max(own, 1)) out.push({ year: years[k]!, i });
    }
  }
  return out;
}

/** Records on ten places or fewer, out of 100+ areas: county or office addresses, not locations. */
export const isCoarse = (nonzero: number, areas: number, total: number) => areas >= 100 && total >= 50 && nonzero > 0 && nonzero <= 10;

/**
 * Reporting breaks: the citywide total of one full year at over three times (or under a third of)
 * the year before, with 500+ records the year before. A new system (DOB NOW), a retention policy, a
 * register keyed by its last-update date. Partial years are left out by the caller.
 */
export function reportingBreaks(series: readonly { year: number; v: number }[]): QualityBreak[] {
  const out: QualityBreak[] = [];
  for (let k = 1; k < series.length; k++) {
    const a = series[k - 1]!, b = series[k]!;
    if (b.year !== a.year + 1 || a.v < 500) continue;
    const r = b.v / a.v;
    if (r > 3 || r < 1 / 3) out.push({ year: b.year, ratio: Math.round(r * 100) / 100 });
  }
  return out;
}

/** Years missing inside the span. */
export function gaps(years: readonly number[]): number[] {
  const s = new Set(years);
  const out: number[] = [];
  for (let y = Math.min(...years) + 1; y < Math.max(...years); y++) if (!s.has(y)) out.push(y);
  return years.length ? out : [];
}

/** Years of silence a cadence allows before the dataset counts as stale or stopped. */
export function staleAfter(cadence: string): number | undefined {
  const c = cadence.toLowerCase();
  if (/daily|weekly|monthly|real.?time|hourly/.test(c)) return 1;
  if (/quarter/.test(c)) return 1;
  if (/annual|year/.test(c)) return 2;
  return undefined;
}
export const isStale = (latestYear: number, cadence: string | undefined, nowYear: number) => {
  const a = cadence ? staleAfter(cadence) : undefined;
  return a != null && nowYear - latestYear > a;
};

/**
 * Day-of-month heaping (ADR 0022): days holding far more of a year's records than the calendar gives
 * them (undated reports defaulted to the 1st). counts[d-1] is the year's records on day d.
 */
export function dayHeaping(counts: readonly number[], year: number, ratio = 1.5, sigmas = 6): { days: number[]; excess: number; extra: number; total: number } {
  const total = counts.reduce((a, b) => a + b, 0);
  if (total < 1000) return { days: [], excess: 0, extra: 0, total };
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const months = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const yearDays = months.reduce((a, b) => a + b, 0);
  const days: number[] = [];
  let excess = 0;
  for (let d = 1; d <= 31; d++) {
    const expected = (total * months.filter((m) => m >= d).length) / yearDays;
    const n = counts[d - 1] ?? 0;
    if (expected > 0 && n >= expected * ratio && n - expected > sigmas * Math.sqrt(expected)) {
      days.push(d);
      excess += n - expected;
    }
  }
  return { days, excess: Math.round((excess / total) * 1000) / 1000, extra: excess, total };
}

/**
 * A dataset's heaping over its pulls, each judged on its own: a late-filed part (this year's file
 * holding last year's dates) heaps where the big historic part, summed with it, would hide it.
 */
export function datasetHeaping(parts: readonly { column: string; year: number; counts: readonly number[] }[]) {
  const year = Math.max(...parts.map((p) => p.year));
  const same = parts.filter((p) => p.year === year);
  const days = new Set<number>();
  let extra = 0, total = 0;
  for (const p of same) {
    const h = dayHeaping(p.counts, year);
    total += h.total;
    for (const d of h.days) days.add(d);
    extra += h.extra;
  }
  if (!days.size || !total) return undefined;
  return { column: same[0]!.column, year, heaped_days: [...days].sort((a, b) => a - b), excess_share: Math.round((extra / total) * 1000) / 1000 };
}

/** Years with fewer records than this are too small to judge a placement shift on. */
export const PLACEMENT_MIN_ROWS = 1000;

/**
 * The share of records without a location, by full year, summed over a dataset's parts, and the
 * years it moved more than PLACEMENT_SHIFT from the year before (ADR 0026). Undefined when no part
 * has counts.
 */
export function datasetPlacement(parts: readonly { columns: readonly string[]; years: Readonly<Record<string, readonly [number, number]>> }[], nowYear: number): Placement | undefined {
  if (!parts.length) return undefined;
  const by = new Map<number, [number, number]>();
  for (const p of parts)
    for (const [y, [n, u]] of Object.entries(p.years)) {
      const year = Number(y);
      if (!(year < nowYear)) continue;
      const a = by.get(year) ?? [0, 0];
      by.set(year, [a[0] + n, a[1] + u]);
    }
  const years = [...by.keys()].filter((y) => by.get(y)![0] >= PLACEMENT_MIN_ROWS).sort((a, b) => a - b);
  if (!years.length) return undefined;
  const share = (y: number) => Math.round((by.get(y)![1] / by.get(y)![0]) * 1000) / 1000;
  const shifts = years
    .slice(1)
    .filter((y, i) => y === years[i]! + 1 && Math.abs(share(y) - share(years[i]!)) > PLACEMENT_SHIFT)
    .map((y) => ({ year: y, from: share(y - 1), to: share(y) }));
  return { columns: [...new Set(parts.flatMap((p) => p.columns))], unplaced: Object.fromEntries(years.map((y) => [String(y), share(y)])), shifts };
}
