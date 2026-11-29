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

/** A school row in the schools set: [name, report type (EMS, HS, HST, EC, D75), school year, lon, lat, { measure: [value, similar schools, students] }]. */
export type SchoolRow = [string, string, number, number | null, number | null, Record<string, [number | null, number | null, number | null]>];

/** Report types that serve each zone level: K-8 reports for elementary and middle, high school reports for high school. */
export const ZONE_TYPES: Record<"es" | "ms" | "hs", ReadonlySet<string>> = {
  es: new Set(["EMS", "EC"]),
  ms: new Set(["EMS"]),
  hs: new Set(["HS", "HST"]),
};

/** Straight-line meters between two [lon, lat] points (equirectangular; exact enough inside the city). */
export function metersApart(a: [number, number], b: [number, number]): number {
  const k = Math.PI / 180;
  const x = (b[0] - a[0]) * k * Math.cos(((a[1] + b[1]) / 2) * k);
  const y = (b[1] - a[1]) * k;
  return Math.round(Math.hypot(x, y) * 6371008.8);
}

/**
 * The nearest schools of a zone level's report types that the lot isn't zoned for, within `max`
 * meters, nearest first: the alternatives a family looks at next (unscreened seats, choice schools).
 */
export function nearestSchools(
  schools: Record<string, SchoolRow>,
  at: [number, number],
  level: "es" | "ms" | "hs",
  exclude: ReadonlySet<string>,
  k = 3,
  max = 2000,
): { dbn: string; m: number }[] {
  const types = ZONE_TYPES[level];
  const out: { dbn: string; m: number }[] = [];
  for (const [dbn, r] of Object.entries(schools)) {
    if (exclude.has(dbn) || !types.has(r[1]) || r[3] == null || r[4] == null) continue;
    const m = metersApart(at, [r[3], r[4]]);
    if (m <= max) out.push({ dbn, m });
  }
  return out.sort((a, b) => a.m - b.m || (a.dbn < b.dbn ? -1 : 1)).slice(0, k);
}
