// Pure pieces of what a compare dossier adds after the asked-for measures: the community district's
// uncapped rent (pumsrent) and which measures Worth knowing leaves out because the preset shows them.
import type { Preset } from "@bludhaven/catalog";
import type { DistrictRent } from "../place/pumsRent";

/** The measures a preset already shows, as Worth knowing names them (`dataset` and `dataset.cat`). */
export const worthSkip = (preset: Preset): Set<string> =>
  new Set(preset.groups.flatMap((g) => g.measures.flatMap((d) => (d.dataset ? [d.dataset, ...(d.cat ? [`${d.dataset}.${d.cat}`] : [])] : []))));

export interface District { v: number; m: number | null; recent: boolean; city: number | null; year: number; puma: string }

/** Recent movers when the sample allows (the nearest public measure of a new lease), else all renters. */
export function districtOf(d: DistrictRent | null): District | null {
  const c = d ? (d.here.recent ?? d.here.all) : null;
  if (!d || !c || c[0] == null) return null;
  const recent = !!d.here.recent;
  return { v: c[0], m: c[1], recent, city: (recent ? d.city.recent : d.city.all)?.[0] ?? null, year: d.year, puma: d.puma };
}

/** The last year of an ACS period ("2019–2023" -> 2023), which sets the cap on its published medians. */
export const periodYear = (period: string) => Number(period.match(/(\d{4})\D*$/)?.[1] ?? 0) || 9999;
