// The tests behind each finding, on one place's monthly counts (y) beside the city's (c).
// Pure functions: run.ts feeds them the panel, the tests feed them synthetic data (ADR 0014).
//
// Every test asks whether the place's share of the city moved. Under "no change", the place's count
// in months A, given its count in A and B together, is binomial with p = city(A) / city(A + B).
// Counts are divided by a dispersion factor first, so bursty records do not pass as signal.
// Discovery reads the even months, confirmation the odd months, so the two halves are independent.
import { binomLower, binomUpper, chi2Tail1, median } from "./stats";

export const RULES = {
  /** Benjamini–Hochberg level per family. */
  fdr: 0.05,
  /** The confirming half's level. */
  confirm: 0.05,
  /** Smallest rate ratio worth a sentence, either way. */
  minRatio: 1.5,
  /** Fewest records in the claimed months, and fewest the earlier share implies there. */
  minRecords: 20,
  /** Past this ratio either way, a shift is almost always coverage (a new program, a geocoder change), not a pattern. */
  maxRatio: 10,
  /** Changepoints are searched for in the last this many months: findings are about now. */
  recent: 36,
  /** Anomaly: the claimed window and the baseline before it, in months. */
  window: 6,
  baseline: 24,
  /** Changepoint: fewest months on each side. */
  minSegment: 6,
  /** Longest series scanned, in months. */
  maxMonths: 120,
} as const;

export interface ShareTest {
  /** Rate ratio of A against B, relative to the city. */
  ratio: number;
  lo: number;
  hi: number;
  pUp: number;
  pDown: number;
}

const sum = (xs: number[], idx: number[]) =>
  idx.reduce((a, i) => a + xs[i]!, 0);

/** Did the place's share of the city in months A differ from months B? */
export function shareTest(
  yA: number,
  cA: number,
  yB: number,
  cB: number,
  phi: number,
): ShareTest {
  const n = yA + yB;
  const p0 = cA / (cA + cB);
  const ratio =
    cA > 0 && cB > 0 && yB > 0 ? yA / cA / (yB / cB) : yA > 0 ? Infinity : 1;
  // 90% interval on the log scale, with a half-count so an empty side stays finite.
  const se = Math.sqrt(phi * (1 / (yA + 0.5) + 1 / (yB + 0.5)));
  const r = cA > 0 && cB > 0 ? (yA + 0.5) / cA / ((yB + 0.5) / cB) : 1;
  if (!(n > 0) || !(p0 > 0 && p0 < 1))
    return { ratio, lo: r, hi: r, pUp: 1, pDown: 1 };
  return {
    ratio,
    lo: r * Math.exp(-1.645 * se),
    hi: r * Math.exp(1.645 * se),
    pUp: binomUpper(yA / phi, n / phi, p0),
    pDown: binomLower(yA / phi, n / phi, p0),
  };
}

/**
 * Records come in bursts (one building, one sweep), so monthly counts scatter more than Poisson
 * counts. We model each place's month as negative binomial: variance = mean × (1 + mean / k). This
 * returns k for the measure, from how much places with enough records scatter around a constant
 * share of the city (a median, so a few real shifts do not move it).
 */
export function burstiness(series: number[][], city: number[]): number {
  const C = city.reduce((a, b) => a + b, 0);
  if (C <= 0) return Infinity;
  const ks: number[] = [];
  for (const y of series) {
    const Y = y.reduce((a, b) => a + b, 0);
    if (Y < 30) continue;
    const s = Y / C;
    let x2 = 0,
      n = 0;
    for (let t = 0; t < y.length; t++) {
      const e = s * city[t]!;
      if (e <= 0) continue;
      x2 += (y[t]! - e) ** 2 / e;
      n++;
    }
    if (n < 2) continue;
    const d = x2 / (n - 1);
    ks.push(d > 1.05 ? Y / n / (d - 1) : 1e6);
  }
  return ks.length ? Math.max(0.1, median(ks)) : Infinity;
}

/** The dispersion factor for one place's tests: 1 + its mean monthly count ÷ k. */
export const dispersionOf = (y: number[], k: number) =>
  Math.min(100, 1 + y.reduce((a, b) => a + b, 0) / Math.max(1, y.length) / k);

/** The typical dispersion factor across places (for reporting). */
export function dispersion(series: number[][], city: number[]): number {
  const k = burstiness(series, city);
  return (
    median(
      series
        .filter((y) => y.reduce((a, b) => a + b, 0) >= 30)
        .map((y) => dispersionOf(y, k)),
    ) || 1
  );
}

export interface Candidate {
  dir: 1 | -1;
  /** Discovery p (after the changepoint's search correction). */
  p: number;
  /** Confirming half's one-sided p in the discovered direction. */
  pConfirm: number;
  /** Confirming half's log ratio has at least half the discovery half's, same sign. */
  holds: boolean;
  /** Index of the first month the claim covers. */
  start: number;
  /** Full-data numbers for the sentence. */
  observed: number;
  expected: number;
  test: ShareTest;
}

const halves = (from: number, to: number) => {
  const even: number[] = [],
    odd: number[] = [];
  for (let t = from; t < to; t++) (t % 2 === 0 ? even : odd).push(t);
  return { even, odd };
};

function confirmOn(
  y: number[],
  c: number[],
  a: number[],
  b: number[],
  phi: number,
  dir: 1 | -1,
  discLog: number,
) {
  const t = shareTest(sum(y, a), sum(c, a), sum(y, b), sum(c, b), phi);
  const pConfirm = dir > 0 ? t.pUp : t.pDown;
  const lr = Math.log(Math.max(1e-9, Number.isFinite(t.ratio) ? t.ratio : 1e9));
  return {
    pConfirm,
    holds: Math.sign(lr) === dir && Math.abs(lr) >= Math.abs(discLog) / 2,
  };
}

function full(y: number[], c: number[], a: number[], b: number[], phi: number) {
  const yA = sum(y, a),
    cA = sum(c, a),
    yB = sum(y, b),
    cB = sum(c, b);
  return {
    test: shareTest(yA, cA, yB, cB, phi),
    observed: yA,
    expected: cB > 0 ? (yB / cB) * cA : 0,
  };
}

export const range = (from: number, to: number) =>
  Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);

/**
 * Whether a tested candidate is a finding. Benjamini–Hochberg runs over every eligible test first;
 * the confirming half, the size floor and the direction are checked after, which only removes
 * findings and so keeps the false-discovery bound.
 */
export function passes(c: Candidate, q: number): boolean {
  const r = c.test.ratio;
  // A place with no records before has no earlier share to compare with: usually coverage that
  // started late (a new inspection program, a new address), not a shift. Never a finding.
  if (!Number.isFinite(r) || r <= 0 || !(c.expected > 0)) return false;
  const dirOk = Math.sign(Math.log(r)) === c.dir;
  const farEnough =
    Math.abs(Math.log(r)) >= Math.log(RULES.minRatio) &&
    Math.abs(Math.log(r)) <= Math.log(RULES.maxRatio);
  const bigEnough =
    c.observed >= RULES.minRecords && c.expected >= RULES.minRecords;
  return (
    q <= RULES.fdr &&
    c.pConfirm < RULES.confirm &&
    c.holds &&
    dirOk &&
    farEnough &&
    bigEnough
  );
}

/** A series is tested only when it has enough records overall; decided before any test is run. */
export const eligible = (y: number[]) =>
  y.reduce((a, b) => a + b, 0) >= 2 * RULES.minRecords;

/** The last `window` months against the `baseline` months before them. */
export function anomaly(
  y: number[],
  c: number[],
  phi: number,
): Candidate | null {
  const T = y.length;
  const w0 = T - RULES.window,
    b0 = w0 - RULES.baseline;
  if (b0 < 0) return null;
  const W = halves(w0, T),
    B = halves(b0, w0);
  const d = shareTest(
    sum(y, W.even),
    sum(c, W.even),
    sum(y, B.even),
    sum(c, B.even),
    phi,
  );
  const dir: 1 | -1 = d.pUp <= d.pDown ? 1 : -1;
  const p = Math.min(1, 2 * Math.min(d.pUp, d.pDown));
  const discLog = Math.log(
    Math.max(1e-9, Number.isFinite(d.ratio) ? d.ratio : 1e9),
  );
  const conf = confirmOn(y, c, W.odd, B.odd, phi, dir, discLog);
  return {
    dir,
    p,
    ...conf,
    start: w0,
    ...full(y, c, range(w0, T), range(b0, w0), phi),
  };
}

/**
 * One recent shift in the place's share: the split month is searched on the even months only (corrected
 * for the number of splits tried), then tested at that month on the odd months.
 */
export function changepoint(
  y: number[],
  c: number[],
  phi: number,
): Candidate | null {
  const T = y.length;
  const m = RULES.minSegment;
  if (T < 4 * m) return null;
  const ev = range(0, T).filter((t) => t % 2 === 0);
  // Prefix sums over the even months.
  const Y = [0],
    C = [0];
  for (const t of ev) {
    Y.push(Y.at(-1)! + y[t]!);
    C.push(C.at(-1)! + c[t]!);
  }
  const n = ev.length,
    Yt = Y[n]!,
    Ct = C[n]!;
  if (Yt <= 0 || Ct <= 0) return null;
  let best = { lr: 0, k: -1 };
  // Splits in the last RULES.recent months only, with at least minSegment months on each side.
  const firstEven = ev.findIndex((t) => t >= Math.max(m, T - RULES.recent));
  const lo = Math.max(Math.ceil(m / 2), firstEven < 0 ? n : firstEven),
    hi = n - Math.ceil(m / 2);
  const xlogx = (a: number, e: number) =>
    a > 0 && e > 0 ? a * Math.log(a / e) : 0;
  for (let k = lo; k <= hi; k++) {
    const y1 = Y[k]!,
      c1 = C[k]!,
      y2 = Yt - y1,
      c2 = Ct - c1;
    if (c1 <= 0 || c2 <= 0) continue;
    const e1 = (Yt * c1) / Ct,
      e2 = (Yt * c2) / Ct;
    const lr = (2 * (xlogx(y1, e1) + xlogx(y2, e2))) / phi;
    if (lr > best.lr) best = { lr, k };
  }
  if (best.k < 0) return null;
  const tries = hi - lo + 1;
  const p = Math.min(1, tries * chi2Tail1(best.lr));
  const split = ev[best.k]!; // first month of the new level
  if (split < m || T - split < m) return null;
  const y1 = Y[best.k]!,
    c1 = C[best.k]!;
  const discLog = Math.log(
    Math.max(1e-9, (Yt - y1) / (Ct - c1) / Math.max(1e-9, y1 / c1)),
  );
  const dir: 1 | -1 = discLog >= 0 ? 1 : -1;
  const odd = range(0, T).filter((t) => t % 2 === 1);
  const conf = confirmOn(
    y,
    c,
    odd.filter((t) => t >= split),
    odd.filter((t) => t < split),
    phi,
    dir,
    discLog,
  );
  return {
    dir,
    p,
    ...conf,
    start: split,
    ...full(y, c, range(split, T), range(0, split), phi),
  };
}

/**
 * A citywide jump inside one month: the six months after a month against the six before differ by
 * at least 1.6 times, and most of that step happens between two neighbouring months. Usually a change
 * in how records are kept (a new form, a renamed category); sometimes a real event.
 */
export function cityStep(c: number[]): { at: number; ratio: number } | null {
  const T = c.length,
    w = 6;
  let best: { at: number; ratio: number } | null = null;
  for (let t = w; t <= T - w; t++) {
    const before = c.slice(t - w, t).reduce((a, b) => a + b, 0) / w;
    const after = c.slice(t, t + w).reduce((a, b) => a + b, 0) / w;
    if (before < 20 || after < 20) continue;
    const r = after / before;
    const step = Math.log(Math.max(1, c[t]!) / Math.max(1, c[t - 1]!));
    if (
      Math.abs(Math.log(r)) >= Math.log(1.6) &&
      Math.sign(step) === Math.sign(Math.log(r)) &&
      Math.abs(step) >= 0.7 * Math.abs(Math.log(r))
    ) {
      if (!best || Math.abs(Math.log(r)) > Math.abs(Math.log(best.ratio)))
        best = { at: t, ratio: r };
    }
  }
  return best;
}

/** The last month a dataset reports in full: trailing months far below the year before are still filling in. */
export function lastFullMonth(city: number[]): number {
  let T = city.length;
  while (T > 13) {
    const prev = median(city.slice(T - 13, T - 1));
    if (city[T - 1]! >= 0.5 * prev) break;
    T--;
  }
  return T - 1;
}

/**
 * Is the shift explained by a reference series? True when the place's share of `ref` in months
 * `after` is not past the effect floor, in the finding's direction, against months `before`.
 * Used two ways: against the borough (a borough-wide shift is not a neighborhood's story), and
 * against an older window (a fall after a one-off campaign is a return to the usual level).
 */
export function sameLevel(
  y: number[],
  ref: number[],
  after: number[],
  before: number[],
  dir: 1 | -1,
): boolean {
  // Against the rest of the reference: a place that is a large part of its borough would otherwise
  // lift the borough with it and look borough-wide (Kensington's no-permit complaints, Nov 29 2026).
  const yA = sum(y, after),
    yB = sum(y, before),
    rA = sum(ref, after) - yA,
    rB = sum(ref, before) - yB;
  if (rA <= 0 || rB <= 0 || (yA <= 0 && yB <= 0)) return false;
  const r = yA / rA / (yB / rB);
  return dir > 0 ? r < RULES.minRatio : r > 1 / RULES.minRatio;
}

/** The older window for the return check: two to five years before the split, at least a year of it. */
export function olderWindow(split: number): number[] | null {
  const to = split - 24,
    from = Math.max(0, split - 60);
  return to - from >= 12 ? range(from, to) : null;
}

/**
 * Records drifting from several places to one (or one to several) in the same borough: one shift
 * whose extra records roughly match the records the opposite shifts lost, within two years. A
 * booking location or a precinct's practice that moved arrests from the South Shore to the North
 * Shore looks like this. It takes three opposite shifts or more: a big borough over two years always
 * has a pair of unrelated ones that happen to balance (Kensington's no-permit complaints did).
 * Returns the ids to hold; each item's excess is observed minus expected.
 */
export function balancing(
  items: { id: string; dir: 1 | -1; at: number; excess: number }[],
  window = 24,
  least = 3,
): Set<string> {
  const held = new Set<string>();
  for (const t of items) {
    const opp = items.filter(
      (u) => u.dir !== t.dir && Math.abs(u.at - t.at) <= window,
    );
    if (opp.length < least) continue;
    const lost = -opp.reduce((a, u) => a + u.excess, 0);
    const r = lost !== 0 ? t.excess / lost : 0;
    if (r >= 0.5 && r <= 2) [t, ...opp].forEach((u) => held.add(u.id));
  }
  return held;
}
