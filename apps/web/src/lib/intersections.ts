// The worst intersections (usefulness Q26, Q27), from the intersections set: crashes that name both
// streets, totalled per intersection by year. Rows are [on street, cross street, borough, lon, lat,
// NTA, [[year, crashes, injured, killed, ped injured, cyclist injured], ...]]. Pure.

export type XRow = [
  a: string,
  b: string,
  boro: string,
  lon: number | null,
  lat: number | null,
  nta: string | null,
  years: number[][],
];
export interface XIndex {
  measures: string[];
  ranked_from: number;
  top: XRow[];
}
/** Indexes into a year row's counts (after the year). */
export const X = { crashes: 0, injured: 1, killed: 2, ped: 3, cyc: 4 } as const;
export type XBy = "severity" | "ped" | "cyc";
export interface XTotal {
  row: XRow;
  t: number[];
}

/** A row's counts summed over years at or after `from`. */
export const sinceOf = (row: XRow, from: number): number[] =>
  row[6]
    .filter((y) => y[0]! >= from)
    .reduce((a, y) => a.map((v, i) => v + (y[i + 1] ?? 0)), [0, 0, 0, 0, 0]);

const BORO: Record<string, string> = {
  manhattan: "MANHATTAN",
  brooklyn: "BROOKLYN",
  queens: "QUEENS",
  bronx: "BRONX",
  "staten island": "STATEN ISLAND",
};
/** The borough a question names, as the collisions data spells it. */
export const boroughIn = (q: string) =>
  Object.entries(BORO).find(([k]) =>
    new RegExp(`\\b${k}\\b`, "i").test(q),
  )?.[1];

/** Worst first: by people killed, then injured, then crashes; or by pedestrians or cyclists injured. */
export function rankIntersections(
  rows: readonly XRow[],
  from: number,
  by: XBy,
  boro?: string,
): XTotal[] {
  const key =
    by === "ped"
      ? [X.ped, X.killed, X.crashes]
      : by === "cyc"
        ? [X.cyc, X.killed, X.crashes]
        : [X.killed, X.injured, X.crashes];
  return rows
    .filter((r) => !boro || r[2].toUpperCase() === boro)
    .map((row) => ({ row, t: sinceOf(row, from) }))
    .filter((x) => x.t[X.crashes]! > 0)
    .sort((p, q) => key.reduce<number>((d, k) => d || q.t[k]! - p.t[k]!, 0));
}

/** "Atlantic Ave & Pennsylvania Ave", in title case. */
export const xName = (r: XRow) => `${title(r[0])} & ${title(r[1])}`;
const title = (s: string) =>
  s
    .toLowerCase()
    .replace(/\b([a-z])/g, (m) => m.toUpperCase())
    .replace(/\b(\d+)(St|Nd|Rd|Th)\b/g, (_, n, s2) => n + s2.toLowerCase());
