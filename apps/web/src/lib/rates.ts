// Fair ranks (ADR 0015, "Time and normalization"): a count ranked across places is mostly a map of
// where people live, so ranks of counts are per 1,000 residents, or per 1,000 homes for housing
// records, from the ACS set, with the count beside. Places too small to carry a rate (parks,
// airports, cemeteries) are left out of the rank rather than topping it.
import { acsValue, type AcsSet } from "@bludhaven/schema";
import type { Boot } from "./boot";
import { loadManifest } from "./data";
import { pubJson } from "./pub";

import { MIN_DENOMINATOR, type Per } from "./per";
import { isResidentialNta } from "./view";
export { isResidentialNta } from "./view";
export { MIN_DENOMINATOR, perFor, type Per } from "./per";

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
