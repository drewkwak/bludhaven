// C2: geography types and the short codes the URL uses for them.

export type GeoType =
  | "block_group"
  | "tract"
  | "puma"
  | "sub_borough"
  | "zip"
  | "nta"
  | "neighborhood"
  | "borough"
  | "city";

/** URL `level` codes (C7) and the C2 geo_type each one maps to. */
export const LEVELS = {
  borough: "borough",
  subboro: "sub_borough",
  nta: "nta",
  zip: "zip",
  se: "neighborhood",
  tract: "tract",
  bg: "block_group",
} as const satisfies Record<string, GeoType>;
export type Level = keyof typeof LEVELS;

export const BOROUGHS = {
  "36005": { code: 2, name: "Bronx" },
  "36047": { code: 3, name: "Brooklyn" },
  "36061": { code: 1, name: "Manhattan" },
  "36081": { code: 4, name: "Queens" },
  "36085": { code: 5, name: "Staten Island" },
} as const;
type CountyFips = keyof typeof BOROUGHS;

export const boroughOfGeoid = (geoid: string) => BOROUGHS[geoid.slice(0, 5) as CountyFips]?.name;
