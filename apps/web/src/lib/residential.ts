// Neighborhoods where people live. NTA 2020 codes number the city's non-residential areas from 50 up
// in each district: 51 Rikers Island, 61 special areas (the Navy Yard, the UN, rail yards), 71
// cemeteries, 81 airports, 91 to 93 parks. A per-resident rate there divides by a few hundred people
// (or by inmates), so "safest", "most calls" and "slowest service" rankings leave them out.

/** True for a 2020 NTA code whose area is mostly homes ("BK0101"), false for parks, airports, cemeteries and jails ("QN8081"). */
export const isResidentialNta = (id: string) => {
  const n = Number(id.slice(-2));
  return !Number.isFinite(n) || n < 50;
};

/** Said under a ranking that leaves them out. */
export const NON_RESIDENTIAL_NOTE =
  "Parks, cemeteries, airports and Rikers Island are left out: few people live there, so a rate per resident means little.";

/** Fewest residents a ZIP code needs to rank per resident (ZIP 11430 is JFK Airport, with about 600). */
export const MIN_ZIP_RESIDENTS = 2000;
