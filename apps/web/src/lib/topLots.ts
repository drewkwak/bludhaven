// "Buildings with the most open violations" (usefulness Q38): the buildings set's citywide file of
// lots with the most open HPD violations, by count and per home (buildings:build, files.top).
export interface TopLots {
  v: 1;
  cols: readonly string[];
  /** Lots under this many homes are left out of the per-home list. */
  minUnits: number;
  most: TopLotRow[];
  perHome: TopLotRow[];
  /** Tax-bill years the stabilized-unit losses span, and the lots that lost the most: [bbl, address, units first, units last]. */
  stabYears?: [number, number];
  stabLost?: [
    bbl: string,
    address: string | null,
    first: number,
    last: number,
  ][];
}
/** [bbl, address, residential units, open HPD violations, of them class C, HPD violations in the last 36 months] */
export type TopLotRow = [
  bbl: string,
  address: string | null,
  units: number | null,
  open: number,
  openC: number,
  hpd36: number,
];

export interface TopLot {
  bbl: string;
  address: string | null;
  units: number | null;
  open: number;
  openC: number;
  hpd36: number;
  perHome: number | null;
}

export const toLot = ([
  bbl,
  address,
  units,
  open,
  openC,
  hpd36,
]: TopLotRow): TopLot => ({
  bbl,
  address,
  units,
  open,
  openC,
  hpd36,
  perHome: units ? open / units : null,
});

/** "Most open violations" by count, or per home when asked ("per apartment", "worst for their size"). */
export const perHomeAsked = (q: string) =>
  /\b(per (home|unit|apartment|apt)|for (its|their) size|relative to size|density)\b/i.test(
    q,
  );

/** "Buildings with the most open violations", "worst buildings in NYC". */
export const topLotsAsked = (q: string) => {
  const s = q.toLowerCase();
  return (
    /\b(buildings?|addresses|properties|apartment buildings?)\b/.test(s) &&
    /\b(most|worst|top|highest)\b/.test(s) &&
    /\b(violations?|hpd|code|repairs?|conditions?|worst)\b/.test(s) &&
    !/\b(this|my|our)\b/.test(s) &&
    !/\b(landlords?|owners?)\b/.test(s)
  );
};

/** The borough of a BBL, by its first digit. */
export const boroughOfBbl = (bbl: string) =>
  ["", "Manhattan", "the Bronx", "Brooklyn", "Queens", "Staten Island"][
    Number(bbl[0])
  ] ?? "";
