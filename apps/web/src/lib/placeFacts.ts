// What a renter weighs about a neighborhood, as rates against the city (QA-48, QA-103): each measure
// per 1,000 residents or homes for every residential neighborhood, from the dataset's neighborhood
// cube or, when it publishes only tracts (housing-code violations), its tracts summed into
// neighborhoods. Shared by the verdicts (features/place/PlaceVerdict) and the side-by-side compare.
import type { AcsSet } from "@bludhaven/schema";
import type { Boot } from "./boot";
import { loadCube, loadIds, loadManifest, type Places } from "./data";
import { eventFrame } from "./eventFrame";
import { ratesPer, type Per, type RateRow } from "./rates";
import { CubeFlag, NO_VALUE } from "@bludhaven/schema";
import { RATS_AND_OTHER } from "./placeVerdict";
import { m } from "../paraglide/messages.js";

export interface FactSpec {
  dataset: string;
  cat?: string;
  /** More categories counted with `cat` (rats: "…and other reason" is a quarter of the rat findings). */
  also?: readonly string[];
  words: string;
  per: Per;
}

/** The renter's measures, in the order a comparison shows them after rent. */
export const RENTER_FACTS: readonly FactSpec[] = [
  { dataset: "nypd", cat: "felony", get words() { return m.tpl_fact_felony(); }, per: "residents" },
  { dataset: "shootings", get words() { return m.tpl_fact_shootings(); }, per: "residents" },
  { dataset: "hpd", get words() { return m.tpl_fact_hpd(); }, per: "homes" },
  { dataset: "rodents", cat: "failed-for-rat-activity", also: [RATS_AND_OTHER], get words() { return m.tpl_fact_rats(); }, per: "residents" },
];

/** Measures a compare can be asked to lead with beyond the renter's ("Bronx vs Brooklyn evictions"). */
export const ASKED_FACTS: readonly FactSpec[] = [
  { dataset: "evictions", get words() { return m.tpl_fact_evictions(); }, per: "homes" },
  { dataset: "311x", cat: "heat-hot-water", get words() { return m.tpl_fact_heat(); }, per: "homes" },
];

export const factKey = (f: Pick<FactSpec, "dataset" | "cat">) => (f.cat ? `${f.dataset}.${f.cat}` : f.dataset);

/**
 * Every residential neighborhood's rate for one measure, over the latest whole year (a few months
 * of this year don't read as a quiet place). Null when the dataset or its category isn't published.
 */
export async function ntaRates(
  boot: Boot,
  acs: AcsSet,
  places: Places | undefined,
  f: FactSpec,
): Promise<{ rows: RateRow[]; period: string } | null> {
  const c = await ntaCounts(boot, places, f);
  return c ? { rows: ratesPer(acs, "nta", f.per, [...c.by].map(([id, v]) => ({ id, v }))), period: c.period } : null;
}

/** Every neighborhood's count for one measure over the latest whole year, before any rate. */
export async function ntaCounts(
  boot: Boot,
  places: Places | undefined,
  f: Pick<FactSpec, "dataset" | "cat" | "also">,
): Promise<{ by: Map<string, number>; period: string } | null> {
  if (!boot.root.datasets[f.dataset]) return null;
  const man = await loadManifest(boot.root, boot.datasets, f.dataset);
  if (!man) return null;
  const level = man.cubes[`${f.dataset}.nta.2020`]
    ? "nta"
    : man.cubes[`${f.dataset}.tract.2020`] && places
      ? "tract"
      : undefined;
  if (!level) return null;
  let ef = await eventFrame(man, 9999, f.cat, undefined, level);
  if (ef && ef.partial === ef.year && ef.years.includes(ef.year - 1))
    ef = await eventFrame(man, ef.year - 1, f.cat, undefined, level);
  if (!ef || ef.level !== level || (f.cat && ef.cat !== f.cat)) return null;
  const by = new Map<string, number>();
  const add = (fr: typeof ef.frame) =>
    fr.ids.forEach((id, i) => {
      const v = fr.areas[i]!.value;
      if (v == null) return;
      const nta = level === "nta" ? id : places!.tract[id]?.[1];
      if (nta) by.set(nta, (by.get(nta) ?? 0) + v);
    });
  add(ef.frame);
  // The same year of each further category; one the dataset doesn't publish is skipped.
  for (const c of f.also ?? []) {
    const more = await eventFrame(man, ef.year, c, undefined, level);
    if (more && more.cat === c && more.level === level && more.year === ef.year) add(more.frame);
  }
  return { by, period: ef.period };
}

/** Median gross rent by neighborhood (ACS 5-year, today's dollars), the latest span, and which are capped. */
export async function ntaRents(
  boot: Boot,
): Promise<{ by: Map<string, number>; capped: Set<string>; year: number; period?: string } | null> {
  return ntaRentsAt(boot);
}

/**
 * Median gross rent by neighborhood, each neighborhood's own census estimate (the figure its page
 * quotes), in a basis and span; the latest span when none is given; null when the span isn't published.
 */
export async function ntaRentsAt(
  boot: Pick<Boot, "root" | "datasets">,
  basis = "real-all",
  year?: number,
): Promise<{ by: Map<string, number>; capped: Set<string>; year: number; period?: string } | null> {
  const m = await loadManifest(boot.root, boot.datasets, "rent");
  const e = m?.cubes["acs5_nta.nta.2020"];
  const path = e?.series[basis] ?? (basis === "nominal" ? undefined : e?.series["real-all"]) ?? e?.series.nominal;
  if (!e || !path) return null;
  const [ids, cube] = await Promise.all([loadIds(e.ids), loadCube(path)]);
  const y = year == null ? cube.years[cube.years.length - 1] : cube.years.find((x) => x.year === year);
  if (!y) return null;
  const by = new Map<string, number>(),
    capped = new Set<string>();
  ids.forEach((id, i) => {
    const v = y.value[i]!;
    if (v === NO_VALUE) return;
    by.set(id, v * (e.scale ?? 1));
    if (y.flags[i]! & CubeFlag.topCoded) capped.add(id);
  });
  return { by, capped, year: y.year, period: e.periods?.[String(y.year)] };
}
