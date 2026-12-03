// The worst intersections (usefulness Q26, Q27), from the intersections set: crashes that name both
// streets, totalled per intersection by year. Rows are [on street, cross street, borough, lon, lat,
// NTA, [[year, crashes, injured, killed, ped injured, cyclist injured], ...], [bike class, install year] | null].
// The 8th field is the best DOT bike route within the index's bike_near_m (sets since Nov 29). Pure.

import { isResidentialNta } from "./view";

export type XRow = [a: string, b: string, boro: string, lon: number | null, lat: number | null, nta: string | null, years: number[][], bike?: [cls: string, year: number | null] | null];
export interface XIndex { measures: string[]; ranked_from: number; top: XRow[]; bike_near_m?: number; bike_classes?: Record<string, string> }
/** Indexes into a year row's counts (after the year). */
export const X = { crashes: 0, injured: 1, killed: 2, ped: 3, cyc: 4 } as const;
export type XBy = "severity" | "ped" | "cyc";
export interface XTotal { row: XRow; t: number[] }

/** A row's counts summed over years at or after `from`. */
export const sinceOf = (row: XRow, from: number): number[] =>
  row[6].filter((y) => y[0]! >= from).reduce((a, y) => a.map((v, i) => v + (y[i + 1] ?? 0)), [0, 0, 0, 0, 0]);

const BORO: Record<string, string> = { manhattan: "MANHATTAN", brooklyn: "BROOKLYN", queens: "QUEENS", bronx: "BRONX", "staten island": "STATEN ISLAND" };
/** The borough a question names, as the collisions data spells it. */
export const boroughIn = (q: string) => Object.entries(BORO).find(([k]) => new RegExp(`\\b${k}\\b`, "i").test(q))?.[1];

/** Worst first: by people killed, then injured, then crashes; or by pedestrians or cyclists injured.
 *  `boro` keeps one borough's corners; `ntas` keeps the corners inside those neighborhoods. */
export function rankIntersections(rows: readonly XRow[], from: number, by: XBy, boro?: string, ntas?: ReadonlySet<string>): XTotal[] {
  const key = by === "ped" ? [X.ped, X.killed, X.crashes] : by === "cyc" ? [X.cyc, X.killed, X.crashes] : [X.killed, X.injured, X.crashes];
  return rows
    // An airport's or park's roads (JFK's Rockaway Blvd ramps) are not a neighborhood's corner.
    .filter((r) => (!boro || r[2].toUpperCase() === boro) && (!ntas || (!!r[5] && ntas.has(r[5]))) && (!r[5] || isResidentialNta(r[5])))
    .map((row) => ({ row, t: sinceOf(row, from) }))
    .filter((x) => x.t[X.crashes]! > 0)
    .sort((p, q) => key.reduce<number>((d, k) => d || q.t[k]! - p.t[k]!, 0));
}

/** "Atlantic Ave & Pennsylvania Ave", in title case. */
export const xName = (r: XRow) => `${title(r[0])} & ${title(r[1])}`;
const title = (s: string) => s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\b(\d+)(St|Nd|Rd|Th)\b/g, (_, n, s2) => n + s2.toLowerCase());

/** Short names of DOT's bike facility classes (I protected, II painted, III shared, L link). */
const BIKE_SHORT: Record<string, string> = { I: "protected lane", II: "painted lane", III: "shared lane", L: "bike link" };
/** "protected lane within 25 m, since 2019", "no bike lane within 25 m"; undefined when the set predates the bike join. */
export function bikeAt(row: XRow, nearM: number): string | undefined {
  if (row.length < 8) return undefined;
  const b = row[7];
  if (!b) return `no bike lane within ${nearM} m`;
  const name = BIKE_SHORT[b[0]] ?? "bike route";
  return `${name} within ${nearM} m${b[1] ? `, since ${b[1]}` : ""}`;
}
/** How many rows have each kind of bike facility: protected, painted or shared, none. */
export function bikeTally(rows: readonly XRow[]): { protected: number; other: number; none: number } | undefined {
  if (!rows.length || rows.some((r) => r.length < 8)) return undefined;
  const t = { protected: 0, other: 0, none: 0 };
  for (const r of rows) {
    if (!r[7]) t.none++;
    else if (r[7][0] === "I") t.protected++;
    else t.other++;
  }
  return t;
}
