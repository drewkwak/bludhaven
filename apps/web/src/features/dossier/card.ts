// The building report card: the plain answers people ask about one lot (are the violations fixed,
// bedbugs, rats, what it sold for, how many homes are rent-stabilized), read from the block file's
// lanes, measures and stabilized-unit years (ADR 0017). Pure functions, so the page and tests share them.
import { laneSum, RODENT_ACTIVE, unpack, type Lot } from "@bludhaven/schema/building";

/** Violations still open, by class. Counts every month on file, not only the strip's years. */
export function openViolations(lot: Lot) {
  const all = laneSum(lot.e["hpdviol.open"]);
  return { all, c: laneSum(lot.e["hpdviol.open:C"]), b: laneSum(lot.e["hpdviol.open:B"]), a: laneSum(lot.e["hpdviol.open:A"]) };
}

/**
 * One count of open violations for the whole page. HPD's live open list (the hpdopen set) is newer
 * than the monthly lane, so when it has the lot its counts win; the report card and "Still open"
 * then agree.
 */
export function openCounts(lot: Lot, live?: Partial<Record<"C" | "B" | "A" | "I", number>> | null) {
  const lane = openViolations(lot);
  if (!live) return lane;
  // Class I is an order (registration, lead-paint paperwork), not a condition to fix: counting it made a
  // building's "open violations" lag what HPD shows as hazards (spot-check, Nov 30).
  const all = (live.C ?? 0) + (live.B ?? 0) + (live.A ?? 0);
  return Object.keys(live).length ? { all, c: live.C ?? 0, b: live.B ?? 0, a: live.A ?? 0 } : lane;
}

/**
 * The latest yearly bedbug filing: its month and the units it reported infested. A big owner files
 * its buildings over a few months (Co-op City: December and January), so the filing season is the
 * latest month and the two before it.
 */
export function lastBedbug(lot: Lot) {
  const f = lot.e.bedbug;
  if (!f?.length) return null;
  const m = f[f.length - 2]!;
  let units = 0;
  for (const [k, v] of unpack(lot.e["bedbug.units"])) if (k <= m && k >= m - 2) units += v;
  return { m, units, filings: laneSum(f) };
}

/** Rodent inspections in a span, and how many found rats. */
export function rodents(lot: Lot, from: number, to: number) {
  const n = laneSum(lot.e.rodent, from, to);
  const rats = RODENT_ACTIVE.reduce((a, k) => a + laneSum(lot.e[k], from, to), 0);
  const lastRats = Math.max(-1, ...RODENT_ACTIVE.map((k) => { const p = lot.e[k]; return p?.length ? p[p.length - 2]! : -1; }));
  return { n, rats, lastRats: lastRats >= 0 ? lastRats : null };
}

/** Recorded sales, newest first: month, how many, the recorded price (a sum when several in a month). */
export function sales(lot: Lot) {
  const price = unpack(lot.e["sales.usd"]);
  return [...unpack(lot.e.sales)].map(([m, n]) => ({ m, n, usd: price.get(m) ?? null })).reverse();
}

/** A building this new when its first tax bill was filed: a drop from that bill isn't read as apartments lost. */
const NEW_BUILDING_YEARS = 5;
/**
 * A new building whose first bills listed the most (Via 57 West: every home in 2017, four years after
 * it was built): how those bills counted is unclear, so the page says the numbers, not "down" or "lost".
 */
export const youngPeak = (st: { first: { year: number }; peak: { year: number } }, built: number | null | undefined) =>
  st.peak.year === st.first.year && !!built && built > 1700 && st.peak.year - built <= NEW_BUILDING_YEARS;

/** Rent-stabilized units by tax bill year, with the first and latest years and the peak. */
export function stabilized(lot: Lot) {
  const years = [...unpack(lot.rs)].map(([year, units]) => ({ year, units }));
  if (!years.length) return null;
  const first = years[0]!, last = years[years.length - 1]!;
  // A year far above both neighbours is a doubled scrape (Parkchester's 2022 bill: 120, 229, 113), not a peak.
  const spike = (i: number) => {
    const p = years[i - 1]?.units, n = years[i + 1]?.units;
    return p != null && n != null && years[i]!.units > 1.5 * Math.max(p, n);
  };
  const peak = years.filter((_, i) => !spike(i)).reduce((a, b) => (b.units > a.units ? b : a), first);
  return { years, first, last, peak };
}

/**
 * A recorded price far too low for the whole building: under $20,000 a home on a lot of 10 homes or
 * more. Those deeds are partial interests, transfers between related companies or a nominal price
 * (Stuyvesant Town's 8,764 homes show "$600,000" in 2020), so the page says so instead of "$68 a home".
 */
export const partialSale = (usd: number | null, homes: number | null) => usd != null && (homes ?? 0) >= 10 && usd / homes! < 20_000;

/** A stabilized count from a tax bill older than this isn't the building today. */
export const STAB_STALE_YEARS = 5;
/** Stabilized units as a share people can read: a tax bill that lists more than the lot's homes reads as all of them. */
export const stabShown = (units: number, homes: number | null) => (homes && units > homes ? homes : units);
