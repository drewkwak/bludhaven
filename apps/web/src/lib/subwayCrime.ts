// NYPD's major felonies in the subway by station complex and by line (the subwaycrime set,
// packages/pipeline/src/sets/subwaycrime.ts), ranked the way a question asks: by count, or per
// million rides so a busy station isn't worst for being busy.

/** [complex id, name, routes, lon, lat, major felonies, of them violent, rides a year in millions]. */
export type StationRow = [
  id: string,
  name: string,
  routes: string,
  x: number,
  y: number,
  major: number,
  violent: number,
  ridesM: number,
];
/** [route, major felonies at its stations, violent, rides a year in millions at its stations, stations]. */
export type LineRow = [route: string, major: number, violent: number, ridesM: number, stations: number];

export interface SubwayCrimeSet {
  year: number;
  headline: { major: number; violent: number; matched_share: number };
  stations: StationRow[];
  lines: LineRow[];
}

export type Grain = "station" | "line";
export type Order = "count" | "rate" | "low";
export type Kind = "major" | "violent";

/** "station-rate-violent" read back (the URL keeps only letters, digits, - and _ in a category); anything else is the default. */
export function readCat(cat: string | undefined): { grain: Grain; order: Order; kind: Kind } {
  const [g, o, k] = (cat ?? "").split(/[-:]/);
  return {
    grain: g === "line" ? "line" : "station",
    order: o === "rate" || o === "low" ? o : "count",
    kind: k === "violent" ? "violent" : "major",
  };
}

/** A station with fewer rides than this a year has too few for a rate: a handful of crimes would top the list. */
export const MIN_RIDES_M = 1;

export interface Ranked {
  key: string;
  name: string;
  routes: string;
  at?: [number, number];
  n: number;
  ridesM: number;
  /** Per million rides. */
  rate: number;
}

const ORDER: Record<Order, (a: Ranked, b: Ranked) => number> = {
  count: (a, b) => b.n - a.n || b.rate - a.rate,
  rate: (a, b) => b.rate - a.rate || b.n - a.n,
  low: (a, b) => a.rate - b.rate || b.ridesM - a.ridesM,
};

/**
 * The Staten Island Railway: NYPD records its crimes under another place type than the subway, so
 * its stations show none here. Left out rather than ranked "safest".
 */
const onlySir = (routes: string) => routes.split(/\s+/).every((r) => r === "SIR");

/** The rows in the order asked, the first `max`. */
export function rankSubwayCrime(
  set: SubwayCrimeSet,
  { grain, order, kind }: { grain: Grain; order: Order; kind: Kind },
  max = 10,
): Ranked[] {
  const v = kind === "violent" ? 1 : 0;
  const rows: Ranked[] =
    grain === "line"
      ? set.lines.map((l) => ({ key: l[0], name: l[0], routes: l[0], n: v ? l[2] : l[1], ridesM: l[3], rate: 0 }))
      : set.stations.map((s) => ({
          key: s[0],
          name: s[1],
          routes: s[2],
          at: [s[3], s[4]],
          n: v ? s[6] : s[5],
          ridesM: s[7],
          rate: 0,
        }));
  const subway = rows.filter((r) => !onlySir(r.routes));
  for (const r of subway) r.rate = r.ridesM > 0 ? r.n / r.ridesM : 0;
  const rated = order === "count" ? subway : subway.filter((r) => r.ridesM >= (grain === "line" ? 0.001 : MIN_RIDES_M));
  return [...rated].sort(ORDER[order]).slice(0, max);
}

/** The whole system's rate per million rides, from the stations (each ride counted once). */
export function systemRate(set: SubwayCrimeSet, kind: Kind) {
  let n = 0,
    rides = 0;
  for (const s of set.stations) {
    if (onlySir(s[2])) continue;
    n += kind === "violent" ? s[6] : s[5];
    rides += s[7];
  }
  return rides > 0 ? n / rides : 0;
}
