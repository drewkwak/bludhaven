// The top or bottom N of a map's areas, honest about ties. A value the source caps (ACS medians
// are top-coded: "$3,501+") says only "at least this", so every capped area ties with every other,
// and an order among them would be invented. Sorting alone used to break the tie by ID, so the
// "top ten tracts by rent" were ten Brooklyn tracts (county 047 sorts before Manhattan's 061) out
// of 96 tied at the cap. Here a tie that crosses the cut is kept whole: all of it is in, and the
// answer says how many share the value.

export interface RankIn {
  id: string;
  v: number;
  capped?: boolean;
}
export interface Ranked<T extends RankIn = RankIn> {
  rows: T[];
  /** Areas tied at the source's cap among the rows (0 when none). */ capped: number;
  /** The size of the tie the cut fell in, when it was kept whole (0 when the cut fell between values). */ tied: number;
}

/** The n highest (or lowest) values, with any tie across the cut kept whole. */
export function rankTop<T extends RankIn>(
  xs: readonly T[],
  dir: "top" | "bottom",
  n = 10,
): Ranked<T> {
  const sorted = xs
    .slice()
    .sort(
      (a, b) =>
        (dir === "top" ? b.v - a.v : a.v - b.v) ||
        Number(!!b.capped) - Number(!!a.capped),
    );
  let end = Math.min(n, sorted.length);
  const edge = sorted[end - 1];
  const same = (x: RankIn) =>
    !!edge && x.v === edge.v && !!x.capped === !!edge.capped;
  const crosses = end < sorted.length && same(sorted[end]!);
  while (end < sorted.length && same(sorted[end]!)) end++;
  const rows = sorted.slice(0, end);
  return {
    rows,
    capped: rows.filter((x) => x.capped).length,
    tied: crosses ? rows.filter(same).length : 0,
  };
}
