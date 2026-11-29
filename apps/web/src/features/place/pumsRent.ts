// Pure helpers for rent without the cap (the `pumsrent` set: median gross rent from ACS microdata by
// community district, borough and city). The published tract medians stop at the survey's top code,
// so the district's uncapped median leads and the tract's figure follows as detail.

export const PUMS_MEASURES = [
  "all",
  "recent",
  "br0",
  "br1",
  "br2",
  "br3",
] as const;
export type PumsMeasure = (typeof PUMS_MEASURES)[number];
/** [median, 90% margin, sampled households]; median and margin are null below the sample floor. */
export type PumsCell = [number | null, number | null, number];
type Series = Record<string, Record<string, PumsCell[]>>;

/** The published set (fields the app reads). */
export interface PumsRentSet {
  v: 1;
  measures: readonly PumsMeasure[];
  labels: Record<PumsMeasure, string>;
  years: number[];
  min_sample: number;
  /** "<PUMA vintage>:<PUMA>" -> year -> one cell per measure. */
  puma: Series;
  borough: Series;
  city: Series;
  tract_puma: Record<string, string>;
  nta_puma: Record<string, string>;
}

export interface DistrictRent {
  year: number;
  puma: string;
  here: Record<PumsMeasure, PumsCell | null>;
  city: Record<PumsMeasure, PumsCell | null>;
}

const pick = (
  set: PumsRentSet,
  row: PumsCell[] | undefined,
): Record<PumsMeasure, PumsCell | null> =>
  Object.fromEntries(
    set.measures.map((m, i) => [
      m,
      row?.[i] && row[i]![0] != null ? row[i]! : null,
    ]),
  ) as Record<PumsMeasure, PumsCell | null>;

/**
 * The latest year's district rent for a tract or a neighborhood, with the city's beside it. Only 2020
 * PUMAs map from 2020 tracts, so it reads the latest year on that vintage (2022 on).
 */
export function districtRent(
  set: PumsRentSet,
  level: "tract" | "nta",
  id: string,
): DistrictRent | null {
  const puma = level === "tract" ? set.tract_puma[id] : set.nta_puma[id];
  if (!puma) return null;
  const series = set.puma[`2020:${puma}`];
  if (!series) return null;
  const year = [...set.years]
    .sort((a, b) => b - a)
    .find((y) => y >= 2022 && series[y]);
  if (year == null) return null;
  return {
    year,
    puma,
    here: pick(set, series[year]),
    city: pick(set, set.city.nyc?.[year]),
  };
}

/**
 * The cap on a published ACS tract median, in its own dollars: $2,000 through the 2010–14 estimates,
 * $3,500 from 2011–15 on (the year is the last of the five).
 */
export const acsRentCap = (year: number) => (year >= 2015 ? 3500 : 2000);
