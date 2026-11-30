// Fair ranks (ADR 0015, "Time and normalization"): a count ranked across places is mostly a map of
// where people live, so ranks of counts are per 1,000 residents, or per 1,000 homes for housing
// records, from the ACS set, with the count beside. Places too small to carry a rate (parks,
// airports, cemeteries) are left out of the rank rather than topping it.
import { acsValue, type AcsSet } from "@bludhaven/schema";
import type { Boot } from "./boot";
import { loadManifest } from "./data";
import { pubJson } from "./pub";

import { isBusy, MIN_DENOMINATOR, shrunkRates, type Per } from "./per";
import { isResidentialNta } from "./view";
export { isResidentialNta } from "./view";
export { MIN_DENOMINATOR, perFor, type Per } from "./per";

/**
 * Fewest residents a ZIP code needs to rank per resident. ZIP 11430 is JFK Airport, with about 600;
 * business-district ZIPs (the Garment District's 10018, Wall Street's) have a few thousand residents
 * and many times as many workers and visitors, so a rate per resident there led every rank (QA-91).
 */
export const MIN_ZIP_RESIDENTS = 10000;

/**
 * `v` is the place's own rate per 1,000. `score` is the rate it ranks by: the count and the residents
 * each pulled toward the city's rate by a typical place's worth of residents (empirical Bayes), so a
 * tract of 1,900 people with one busy depot can't outrank a full neighborhood on a few thousand
 * records. A place the size of the typical one moves halfway to the city's rate; a large one barely.
 */
export interface RateRow { id: string; v: number; n: number; den: number; score: number }

/**
 * Each area's count as a rate per 1,000, for the areas big enough to carry one. Neighborhoods coded
 * as parks, cemeteries, airports or Rikers Island are left out however many people the census counts
 * there, and a ZIP code needs more residents than a tract (one ZIP is JFK Airport).
 */
export function ratesPer(acs: AcsSet, level: "tract" | "nta" | "zip", per: Per, rows: readonly { id: string; v: number }[]): RateRow[] {
  const field = per === "homes" ? "housing_units" : "population";
  const min = level === "zip" && per === "residents" ? Math.max(MIN_ZIP_RESIDENTS, MIN_DENOMINATOR[per]) : MIN_DENOMINATOR[per];
  const out: RateRow[] = [];
  for (const r of rows) {
    if (level === "nta" && !isResidentialNta(r.id)) continue;
    // A business district would lead every per-resident rank on its commuters (ADR 0032).
    if (per === "residents" && isBusy(acs, level, r.id)) continue;
    const den = acsValue(acs, acs[level][r.id], field).e;
    if (den == null || den < min) continue;
    out.push({ id: r.id, v: Math.round((r.v * 10000) / den) / 10, n: r.v, den, score: 0 });
  }
  shrunkRates(out).forEach((x, i) => (out[i]!.score = x));
  return out;
}

/**
 * Rows, in their ranked order, whose own rate is higher than a place ranked above them: a smaller
 * place, whose rate the rank weighs toward the city's. Without a word, "62 per 1,000" under "48 per
 * 1,000" reads as a wrong order, so each is named with its residents.
 */
export function weighedDown<T extends { id: string; v: number }>(rows: readonly T[]): Set<string> {
  const out = new Set<string>();
  let low = Infinity;
  for (const r of rows) {
    if (r.v > low) out.add(r.id);
    low = Math.min(low, r.v);
  }
  return out;
}

/** The ACS set, when published. This module loads only when a rank is asked for. */
export async function loadAcs(boot: Boot): Promise<AcsSet | null> {
  const m = await loadManifest(boot.root, boot.datasets, "acs");
  return m?.files?.set ? pubJson<AcsSet>(m.files.set) : null;
}

/** How many times the next place's rate a place must reach to be set apart from a rank. */
export const APART_RATIO = 5;

/**
 * Places whose rate dwarfs every other's: a rate more than APART_RATIO times the next-highest place's,
 * on at least a few hundred records. One tract with 124,000 noise complaints, 85% of its 311, is
 * repeat reports at one spot (a pile-up the quality step missed), not the loudest part of the city;
 * ranked first, it would hide the real top. They are named beside the rank instead. At most three.
 */
export function setApart<T extends { id: string; v: number; n: number }>(rows: readonly T[]): { kept: T[]; apart: T[] } {
  const sorted = [...rows].sort((a, b) => b.v - a.v);
  const apart: T[] = [];
  while (apart.length < 3 && sorted.length > 2) {
    const [a, b] = sorted as [T, T];
    if (!(b.v > 0) || a.v <= APART_RATIO * b.v || a.n < 300) break;
    apart.push(sorted.shift()!);
  }
  const out = new Set(apart.map((x) => x.id));
  return { kept: rows.filter((x) => !out.has(x.id)), apart };
}
