// Named record sets (an addition to C4): small JSON files a dataset ships under its manifest `files`,
// read whole by the browser. Shapes shared by the pipeline that writes them and the app that reads them.

// ── restaurants: each restaurant's latest DOHMH inspection ──────────────────────────────────────
// files.index -> RestaurantsIndex; files.failed -> RestaurantRow[] (citywide failing, worst first);
// files.nta is a folder: `${files.nta}${ntaId}.json` -> RestaurantRow[] (every restaurant there, worst
// first; "_" holds restaurants without a point).

/** The columns of each restaurant row, in order. */
export const RESTAURANT_FIELDS = [
  "camis", "name", "address", "zip", "cuisine", "lon", "lat", "tract", "nta",
  "inspected", "score", "grade", "graded", "last_closed", "critical", "codes", "failed",
] as const;

/** Why a restaurant fails, as bits of RestaurantRow's last field (0 = passing). */
export const RESTAURANT_FAIL = { closed: 1, grade_c: 2, score: 4 } as const;
/** Scores from this up are in the C range (14–27 is B, 0–13 is A). */
export const RESTAURANT_FAIL_SCORE = 28;

export type RestaurantRow = [
  camis: string,
  name: string | null,
  address: string | null,
  zip: string | null,
  cuisine: string | null,
  lon: number | null,
  lat: number | null,
  /** 2020 tract GEOID. */
  tract: string | null,
  nta: string | null,
  /** Date (YYYY-MM-DD) of the latest scored inspection. */
  inspected: string,
  score: number | null,
  /** Latest letter grade (A, B or C) and its inspection date. */
  grade: "A" | "B" | "C" | null,
  graded: string | null,
  /** Date of the latest DOHMH closure in the source's window (about three years). */
  last_closed: string | null,
  /** Critical violations cited at the latest scored inspection, and their codes (see RestaurantsIndex.violations). */
  critical: number,
  codes: string[],
  failed: number,
];

/** [restaurants, failing, closed] */
export type RestaurantCounts = [number, number, number];

export interface RestaurantsIndex {
  v: 1;
  /** The source's last update (YYYY-MM-DD). */
  as_of: string;
  fields: typeof RESTAURANT_FIELDS;
  fail: typeof RESTAURANT_FAIL & { score_from: number };
  /** Critical violation code -> DOHMH's text. */
  violations: Record<string, string>;
  totals: { restaurants: number; failing: number; closed: number; grade_c: number; score_28: number; unplaced: number };
  tract: Record<string, RestaurantCounts>;
  nta: Record<string, RestaurantCounts>;
  zip: Record<string, RestaurantCounts>;
  /** ZIP -> the NTA files that hold its restaurants. */
  zip_ntas: Record<string, string[]>;
}

// ── acs: denominators from the American Community Survey 5-year estimates ─────────────────────────
// files.set -> AcsSet.

export const ACS_FIELD_NAMES = [
  "population", "housing_units", "occupied", "vacant", "owner_occupied", "renter_occupied", "households", "median_household_income",
  // Hispanic or Latino origin by race (B03002): Hispanic of any race, then each race alone, not Hispanic.
  // They sum to population. Sets published before these were added lack them (acsValue reads null).
  "hispanic", "nh_white", "nh_black", "nh_asian", "nh_aian", "nh_nhpi", "nh_other", "nh_two_or_more",
] as const;
export type AcsFieldName = (typeof ACS_FIELD_NAMES)[number];

/** [estimate, margin, estimate, margin, ...] in AcsSet.fields order; a margin is the 90% half-width; null where unpublished. */
export type AcsRow = (number | null)[];

export interface AcsSet {
  name: string;
  /** e.g. "2024 5-year". */
  vintage: string;
  fields: AcsFieldName[];
  /** Field -> ACS table line, e.g. "B01003_001". */
  sources: Record<AcsFieldName, string>;
  tract: Record<string, AcsRow>;
  nta: Record<string, AcsRow>;
  zip: Record<string, AcsRow>;
  /** By county FIPS (36005 Bronx, 36047 Brooklyn, 36061 Manhattan, 36081 Queens, 36085 Staten Island). */
  borough: Record<string, AcsRow>;
  city: { nyc: AcsRow };
  /** How median household income was made and where it is capped (ADR 0021). Absent in sets before it. */
  income?: AcsIncome;
  /**
   * Jobs located in each place (LEHD LODES workplace counts, all jobs), so a rate per resident can be
   * read against who is actually there by day (ADR 0032). Absent in sets before it, or when LODES
   * could not be read; a place missing from a map has no jobs on file.
   */
  jobs?: AcsJobs;
}

export interface AcsJobs {
  /** e.g. "LODES 8 WAC 2022". */
  source: string;
  year: number;
  tract: Record<string, number>;
  nta: Record<string, number>;
  zip: Record<string, number>;
  city: { nyc: number };
}

/**
 * Median household income (B19013) is a median, so it cannot be summed: tracts, ZIPs and boroughs carry
 * the Bureau's published value; NTAs and the city carry a median interpolated from summed household
 * counts in B19001's 16 brackets, with a null margin. Both are capped.
 */
export interface AcsIncome {
  /** Lower bound of each B19001 bracket, in dollars of the vintage; the last bracket is open-ended. */
  brackets: number[];
  /** Levels whose median is interpolated from brackets rather than published. */
  derived: ("nta" | "city")[];
  /** A published median at this value means "this or more" (the Bureau's top code). */
  topcoded_at: number;
  /** An interpolated median at this value fell in the open top bracket: "this or more". */
  derived_top: number;
  /**
   * An earlier 5-year vintage that shares no years with this one, for change: its median household
   * income in this set's dollars, on this set's places. Tracts and NTAs are carried from the older
   * tracts by land-area share of each tract's bracket counts, then interpolated, so every level is
   * derived there; boroughs and the city likewise. A value is null where the place had no households
   * then or its median fell in the open top bracket. Absent when the older vintage could not be read.
   */
  earlier?: {
    vintage: string;
    /** CPI-U annual average of this set's last year over the older set's last year. */
    cpi_factor: number;
    tract: Record<string, number | null>;
    nta: Record<string, number | null>;
    borough: Record<string, number | null>;
    city: { nyc: number | null };
  };
}

/** Read one field's estimate and margin from an AcsRow. */
export const acsValue = (set: Pick<AcsSet, "fields">, row: AcsRow | undefined, field: AcsFieldName) => {
  const i = set.fields.indexOf(field);
  return i < 0 || !row ? { e: null, m: null } : { e: row[i * 2] ?? null, m: row[i * 2 + 1] ?? null };
};
