// The end-to-end fixture's building: 1 Stuyvesant Oval (Stuyvesant Town, Manhattan), a public
// landmark complex, so no family home is ever the example. Its lot, BIN, neighbors and every count
// the fixture gives it are invented for tests and say so; the tract, ZIP and neighborhood are real.
export const LOT = {
  bbl: "1009720001",
  block: "100972",
  house: "1",
  street: "STUYVESANT OVAL",
  zip: "10009",
  boro: 1,
  borough: "Manhattan",
  tract: "36061004400",
  nta: "MN0601",
  // Invented: the fixture's own BIN, not the city's.
  bin: "1099001",
  lon: -73.9776,
  lat: 40.7316,
} as const;
/** Two invented neighbors on the same lot block. */
export const NEXT = { bbl: "1009720005", house: "5" } as const;
export const OWNED = { bbl: "1009720010", house: "7" } as const;
