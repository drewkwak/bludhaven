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

export interface RateRow {
  id: string;
  v: number;
  n: number;
  den: number;
}

/** Each area's count as a rate per 1,000, for the areas big enough to carry one. */
export function ratesPer(
  acs: AcsSet,
  level: "tract" | "nta" | "zip",
  per: Per,
  rows: readonly { id: string; v: number }[],
): RateRow[] {
  const field = per === "homes" ? "housing_units" : "population";
  const out: RateRow[] = [];
  for (const r of rows) {
    const den = acsValue(acs, acs[level][r.id], field).e;
    if (den == null || den < MIN_DENOMINATOR[per]) continue;
    out.push({
      id: r.id,
      v: Math.round((r.v * 10000) / den) / 10,
      n: r.v,
      den,
    });
  }
  return out;
}

/** The ACS set, when published. This module loads only when a rank is asked for. */
export async function loadAcs(boot: Boot): Promise<AcsSet | null> {
  const m = await loadManifest(boot.root, boot.datasets, "acs");
  return m?.files?.set ? pubJson<AcsSet>(m.files.set) : null;
}
