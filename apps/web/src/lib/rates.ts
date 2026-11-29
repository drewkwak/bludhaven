// Fair ranks (ADR 0015, "Time and normalization"): a count ranked across places is mostly a map of
// where people live, so ranks of counts are per 1,000 residents, or per 1,000 homes for housing
// records, from the ACS set, with the count beside. Places too small to carry a rate (parks,
// airports, cemeteries) are left out of the rank rather than topping it.
import { acsValue, type AcsSet } from "@bludhaven/schema";
import type { Boot } from "./boot";
import { loadManifest } from "./data";
import { pubJson } from "./pub";

import { MIN_DENOMINATOR, type Per } from "./per";
export { MIN_DENOMINATOR, perFor, type Per } from "./per";

// Neighborhoods where people live. NTA 2020 codes number the city's non-residential areas from 50 up
// in each district: 51 Rikers Island, 61 special areas (the Navy Yard, the UN, rail yards), 71
// cemeteries, 81 airports, 91 to 93 parks. A per-resident rate there divides by a few hundred people
// (or by inmates), so "safest", "most calls" and "slowest service" rankings leave them out.

/** True for a 2020 NTA code whose area is mostly homes ("BK0101"), false for parks, airports, cemeteries and jails ("QN8081"). */
export const isResidentialNta = (id: string) => {
  const n = Number(id.slice(-2));
  return !Number.isFinite(n) || n < 50;
};

/** Fewest residents a ZIP code needs to rank per resident (ZIP 11430 is JFK Airport, with about 600). */
export const MIN_ZIP_RESIDENTS = 2000;

export interface RateRow { id: string; v: number; n: number; den: number }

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
    const den = acsValue(acs, acs[level][r.id], field).e;
    if (den == null || den < min) continue;
    out.push({ id: r.id, v: Math.round((r.v * 10000) / den) / 10, n: r.v, den });
  }
  return out;
}

/** The ACS set, when published. This module loads only when a rank is asked for. */
export async function loadAcs(boot: Boot): Promise<AcsSet | null> {
  const m = await loadManifest(boot.root, boot.datasets, "acs");
  return m?.files?.set ? pubJson<AcsSet>(m.files.set) : null;
}
