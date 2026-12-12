// Geographic primitives for NYC: flat-earth distance and borough lookup tables.

/** Metres per degree of latitude at NYC's latitude, and per degree of longitude at the equator. */
export const M_LAT = 110_540;
export const M_LON_EQ = 111_320;
/** Metres per degree of longitude at NYC's latitude (~40.7°N). */
export const M_LON_NYC = M_LON_EQ * Math.cos((40.7 * Math.PI) / 180);

/** Metres between two (lat, lon) points (equirectangular; good to well under 1% across NYC). */
export function metres(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const k = Math.cos((((lat1 + lat2) / 2) * Math.PI) / 180);
  return Math.hypot((lon2 - lon1) * M_LON_EQ * k, (lat2 - lat1) * M_LAT);
}

/** Metres between two [lon, lat] points. */
export const metresPoints = ([lon1, lat1]: readonly [number, number], [lon2, lat2]: readonly [number, number]): number =>
  metres(lat1, lon1, lat2, lon2);

/** Borough name (title case) -> 5-digit county FIPS code. */
export const BORO_FIPS: Record<string, string> = {
  Manhattan: "36061",
  Bronx: "36005",
  Brooklyn: "36047",
  Queens: "36081",
  "Staten Island": "36085",
};

/** Borough name (lower case) -> 5-digit county FIPS code. */
export const BORO_FIPS_LOWER: Record<string, string> = {
  manhattan: "36061",
  brooklyn: "36047",
  queens: "36081",
  bronx: "36005",
  "staten island": "36085",
};

export type BoroCode = "MN" | "BX" | "BK" | "QN" | "SI";

/** Two-letter NTA prefix / borough code -> 5-digit county FIPS code. */
export const BORO_CODE_TO_FIPS: Record<BoroCode, string> = {
  MN: "36061",
  BX: "36005",
  BK: "36047",
  QN: "36081",
  SI: "36085",
};

/** 5-digit county FIPS code -> two-letter borough code. */
export const FIPS_TO_BORO_CODE: Record<string, BoroCode> = {
  "36061": "MN",
  "36005": "BX",
  "36047": "BK",
  "36081": "QN",
  "36085": "SI",
};

/** 5-digit county FIPS code -> readable borough name (with "the Bronx"). */
export const FIPS_TO_BORO_NAME: Record<string, string> = {
  "36061": "Manhattan",
  "36005": "the Bronx",
  "36047": "Brooklyn",
  "36081": "Queens",
  "36085": "Staten Island",
};

const BORO_RE: readonly [RegExp, string][] = Object.entries(BORO_FIPS_LOWER).map(([w, fips]) => [
  new RegExp(`\\b${w}\\b`, "i"),
  fips,
]);

/** First NYC borough named in free text, as its 5-digit county FIPS code. */
export const matchBoroughFips = (q: string): string | undefined => BORO_RE.find(([re]) => re.test(q))?.[1];
