// Rates per 1,000 residents or homes (ADR 0015, "Time and normalization"). Pure, so tests and any
// panel can use it without loading data.
import { acsValue, count, type AcsSet } from "@bludhaven/schema";

export type Per = "residents" | "homes";
/** Below this, a rate per 1,000 swings on a handful of records. */
export const MIN_DENOMINATOR: Record<Per, number> = { residents: 500, homes: 200 };

/**
 * Jobs for every resident at or above which a place is a business district (ADR 0032): a rate per
 * resident there counts the commuters and visitors, not the risk to someone who lives there (a
 * Midtown tract of 2,362 residents read "159 felony complaints per 1,000 residents", QA-201).
 */
export const BUSY_RATIO = 2;

/** Jobs located here for every resident, from the acs set's LODES block; null when either is unknown. */
export function jobsPerResident(acs: AcsSet, level: "tract" | "nta" | "zip", id: string): number | null {
  const j = acs.jobs?.[level]?.[id];
  const p = acsValue(acs, acs[level][id], "population").e;
  return j == null || !p ? null : j / p;
}
export const isBusy = (acs: AcsSet, level: "tract" | "nta" | "zip", id: string) => (jobsPerResident(acs, level, id) ?? 0) >= BUSY_RATIO;

/** Housing records are counted per home; everything else per resident. */
export const perFor = (domain: string): Per => (domain === "housing" || domain === "buildings" ? "homes" : "residents");

/**
 * The count here as a rate per 1,000 residents or homes, from the ACS set, and the city's the same
 * way: counts mostly map where people live, so the rate is the fair comparison. Places too small to
 * carry a rate (parks, airports) get none.
 */
export function perThousand(acs: AcsSet, level: "tract" | "nta" | "zip", id: string, here: number, city: number | null, per: Per) {
  const field = per === "homes" ? "housing_units" : "population";
  const den = acsValue(acs, acs[level][id], field).e;
  if (den == null || den < MIN_DENOMINATOR[per]) return null;
  if (per === "residents" && isBusy(acs, level, id)) return null;
  const cden = acsValue(acs, acs.city.nyc, field).e;
  return { here: (here * 1000) / den, city: city != null && cden ? (city * 1000) / cden : null, per: per === "homes" ? "homes" : "residents" };
}
export const rateText = (x: number) => (x >= 100 ? count(Math.round(x)) : x >= 10 ? x.toFixed(0) : x.toFixed(1));

/**
 * Rates to rank by: each place's count and residents pulled toward the overall rate by the median
 * place's residents (empirical Bayes), per 1,000. A typical-size place moves halfway to the overall
 * rate; a big one barely; a small one with a burst of records can't lead on the burst alone.
 */
export function shrunkRates(rows: readonly { n: number; den: number }[]): number[] {
  const dens = rows.map((r) => r.den).sort((a, b) => a - b);
  const k = dens.length ? dens[dens.length >> 1]! : 0;
  const n = rows.reduce((a, r) => a + r.n, 0), d = rows.reduce((a, r) => a + r.den, 0);
  const all = d ? n / d : 0;
  return rows.map((r) => ((r.n + k * all) * 1000) / (r.den + k || 1));
}
