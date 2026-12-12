// The building report card: open violations, bedbugs, rats, sales, rent stabilization (ADR 0017).
import { laneSum, RODENT_ACTIVE, unpack, type Lot } from "@bludhaven/schema/building";

export function openViolations(lot: Lot) {
  return {
    all: laneSum(lot.e["hpdviol.open"]),
    c: laneSum(lot.e["hpdviol.open:C"]),
    b: laneSum(lot.e["hpdviol.open:B"]),
    a: laneSum(lot.e["hpdviol.open:A"]),
  };
}

export function openCounts(lot: Lot, live?: Partial<Record<"C" | "B" | "A" | "I", number>> | null) {
  const lane = openViolations(lot);
  if (!live || !Object.keys(live).length) return lane;
  const c = live.C ?? 0, b = live.B ?? 0, a = live.A ?? 0;
  return { all: c + b + a, c, b, a };
}

export function lastBedbug(lot: Lot) {
  const f = lot.e.bedbug;
  if (!f?.length) return null;
  const m = f[f.length - 2]!;
  let units = 0;
  for (const [k, v] of unpack(lot.e["bedbug.units"])) if (k <= m && k >= m - 2) units += v;
  return { m, units, filings: laneSum(f) };
}

export function rodents(lot: Lot, from: number, to: number) {
  const n = laneSum(lot.e.rodent, from, to);
  const rats = RODENT_ACTIVE.reduce((a, k) => a + laneSum(lot.e[k], from, to), 0);
  const lastRats = Math.max(-1, ...RODENT_ACTIVE.map((k) => { const p = lot.e[k]; return p?.length ? p[p.length - 2]! : -1; }));
  return { n, rats, lastRats: lastRats >= 0 ? lastRats : null };
}

export function sales(lot: Lot) {
  const price = unpack(lot.e["sales.usd"]);
  return [...unpack(lot.e.sales)].map(([m, n]) => ({ m, n, usd: price.get(m) ?? null })).reverse();
}

export const youngPeak = (st: { first: { year: number }; peak: { year: number } }, built: number | null | undefined) =>
  st.peak.year === st.first.year && !!built && built > 1700 && st.peak.year - built <= 5;

export function stabilized(lot: Lot) {
  const years = [...unpack(lot.rs)].map(([year, units]) => ({ year, units }));
  if (!years.length) return null;
  const first = years[0]!, last = years.at(-1)!;
  const peak = years
    .filter((y, i) => {
      const p = years[i - 1]?.units, n = years[i + 1]?.units;
      return !(p != null && n != null && y.units > 1.5 * Math.max(p, n));
    })
    .reduce((a, b) => (b.units > a.units ? b : a), first);
  return { years, first, last, peak };
}

export const partialSale = (usd: number | null, homes: number | null) =>
  usd != null && (homes ?? 0) >= 10 && usd / homes! < 20_000;
export const STAB_STALE_YEARS = 5;
export const stabShown = (units: number, homes: number | null) => (homes && units > homes ? homes : units);
