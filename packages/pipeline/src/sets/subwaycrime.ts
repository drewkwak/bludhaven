// Crime in the subway, by station and by line: NYPD complaints whose place is the subway ("TRANSIT -
// NYC SUBWAY"), each matched to the station complex it names, counted for the last full year, and
// set against the rides each station takes, so a busy station isn't "worst" for being busy.
//
// NYPD records the station by name (station_name), and its point is the station's, except for about
// one in eight whose point is the transit district office that took the report. So a complaint is
// matched by its station name first, among complexes near its point, and by distance only when the
// name says nothing. A point shared by complaints naming many stations is a transit district office,
// so those complaints go by name alone, and a name several complexes share ("14 STREET") by itself
// is left unmatched rather than given to one of them. A few names NYPD writes differently from the
// MTA are listed in RENAMED.
//
// Counted: the seven major felonies NYPD's own transit totals count (murder, rape, robbery, felony
// assault, burglary, grand larceny, grand larceny of a car), and of them the violent four. The build
// refuses to publish when the year's total is far from NYPD's published transit figure.
//
// Rides: the subway set's average weekday and weekend-day entries at each complex (MTA hourly
// ridership, recent weeks), scaled to a year. Lines: a line's stations together (a station on two
// lines counts for both), per million rides at those stations.
//
// Only offense, date, place and station fields are read: no victim or suspect fields.
import { decodeDataset, decodeRoot } from "@bludhaven/schema";
import { log } from "../log";
import { hash8, openStore, publishDataset, PUB } from "../publish/publish";
import { assertExpected, type Expectations } from "../quality/expect";
import { pull, str, type Want } from "./projects";

export const SUBWAY_CRIME_SOURCES = {
  hist: { id: "qgea-i56i", name: "NYPD Complaint Data Historic" },
  ytd: { id: "5uac-w243", name: "NYPD Complaint Data Current (Year To Date)" },
} as const;

export const SUBWAY_PREMISE = "TRANSIT - NYC SUBWAY";

/** NYPD's seven major felonies, as its complaint data names them. */
export const MAJOR = new Set([
  "MURDER & NON-NEGL. MANSLAUGHTER",
  "RAPE",
  "ROBBERY",
  "FELONY ASSAULT",
  "BURGLARY",
  "GRAND LARCENY",
  "GRAND LARCENY OF MOTOR VEHICLE",
]);
export const VIOLENT = new Set(["MURDER & NON-NEGL. MANSLAUGHTER", "RAPE", "ROBBERY", "FELONY ASSAULT"]);

const WANT: Want = {
  key: ["cmplnt_num"],
  date: ["cmplnt_fr_dt"],
  ofns: ["ofns_desc"],
  station: ["station_name"],
  lat: ["latitude"],
  lon: ["longitude"],
};

/** Days of each kind in a year, to scale average daily entries to a year's rides. */
const WEEKDAYS = 250;
const WEEKEND_DAYS = 115;

/** NYPD station names that name another complex than their words suggest. */
export const RENAMED: Record<string, string> = {
  "broadway-east new york": "broadway junction",
  "eastern parkway": "broadway junction",
  "chambers street-wtc": "world trade center",
  "chambers st-wtc": "world trade center",
  // NYPD files the Barclays Center complex under its street names.
  "atlantic avenue": "atlantic av-barclays ctr",
  "pacific street": "atlantic av-barclays ctr",
};

/** Words both lists write differently: "STREET" and "St", "AVENUE" and "Av". */
const SAME: Record<string, string> = {
  street: "st",
  streets: "st",
  avenue: "av",
  ave: "av",
  road: "rd",
  place: "pl",
  square: "sq",
  parkway: "pkwy",
  boulevard: "blvd",
  plaza: "plz",
  center: "ctr",
  centre: "ctr",
  heights: "hts",
  junction: "jct",
  terminal: "term",
  east: "e",
  west: "w",
  north: "n",
  south: "s",
  saint: "st",
  fort: "ft",
  mount: "mt",
  beach: "bch",
  park: "pk",
  highway: "hwy",
  turnpike: "tpke",
  expressway: "expy",
  "1st": "1",
  "2nd": "2",
  "3rd": "3",
};

/** A station name as comparable words: "125 STREET" and "125 St" both read ["125", "st"]. */
export function nameTokens(name: string): string[] {
  const n = name.toLowerCase().trim();
  const renamed = RENAMED[n] ?? n;
  return renamed
    .replace(/&/g, " ")
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((w) => SAME[w] ?? w.replace(/^(\d+)(st|nd|rd|th)$/, "$1"))
    .filter((w) => w !== "station" && w !== "the" && w !== "subway");
}

export interface ComplexPoint {
  id: string;
  name: string;
  routes: string;
  x: number;
  y: number;
}

const KX = 111_320 * Math.cos((40.7 * Math.PI) / 180);
const KY = 110_540;
const metres = (a: [number, number], b: [number, number]) => Math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * KY);

/** How far a named station may be from the complaint's point (the district office can be across a borough). */
export const NAMED_M = 8_000;
/** How near a station must be for the complaint's point to decide it. */
export const NEAREST_M = 350;

/**
 * The complex a complaint was at. Its point decides when a station is very near it: of those within
 * NEAREST_M, the nearest whose name shares the complaint's station words, else the nearest. With no
 * station that near, or no usable point (none, or a district office's), the name decides: the
 * complex that matches it best, nearest first within NAMED_M of a point. A name several complexes
 * match equally ("14 STREET", "57 STREET") with no point to choose by is none of them.
 */
export function matchComplex(
  station: string,
  at: [number, number] | null,
  complexes: ComplexPoint[],
  tokens = complexTokens(complexes),
): string | null {
  const want = nameTokens(station);
  return (at ? nearby(want, at, complexes, tokens) : null) ?? byName(want, at, complexes, tokens);
}

/** The complex at the point: the nearest within NEAREST_M, preferring one the name matches. */
function nearby(
  want: string[],
  at: [number, number],
  complexes: ComplexPoint[],
  tokens: Map<string, Set<string>>,
): string | null {
  const near = complexes
    .map((c) => ({ id: c.id, d: metres(at, [c.x, c.y]), named: nameScore(want, tokens.get(c.id)) >= 0.5 }))
    .filter((x) => x.d <= NEAREST_M)
    .sort((x, y) => Number(y.named) - Number(x.named) || x.d - y.d);
  return near[0]?.id ?? null;
}

/** The complex named: the best match, nearest first within NAMED_M of a point; with no point, only a sole best. */
function byName(
  want: string[],
  at: [number, number] | null,
  complexes: ComplexPoint[],
  tokens: Map<string, Set<string>>,
): string | null {
  if (!want.length) return null;
  const scored = complexes
    .map((c) => {
      const d = at ? metres(at, [c.x, c.y]) : 0;
      return { id: c.id, d, score: d > NAMED_M ? 0 : nameScore(want, tokens.get(c.id)) };
    })
    .filter((x) => x.score >= 0.5);
  const top = Math.max(0, ...scored.map((x) => x.score));
  const best = scored.filter((x) => x.score === top).sort((x, y) => x.d - y.d);
  if (!at && best.length > 1) return null;
  return best[0]?.id ?? null;
}

/** The share of the complaint's station words a complex's name has: none unless it has all the numbers. */
function nameScore(want: string[], have = new Set<string>()): number {
  if (want.some((w) => /^\d+$/.test(w) && !have.has(w))) return 0;
  return want.filter((w) => have.has(w)).length / want.length;
}

/**
 * Points that stand for an office, not a platform: about one in eight complaints is placed at its
 * transit district's office, so one point carries complaints naming many stations. Those complaints
 * are matched by their name alone, never by that point.
 */
export function officePoints(rows: { station: string; at: [number, number] | null }[], minNames = 3): Set<string> {
  const names = new Map<string, Set<string>>();
  for (const r of rows) {
    if (!r.at) continue;
    const k = pointKey(r.at);
    const set = names.get(k) ?? new Set<string>();
    set.add(r.station.trim().toUpperCase());
    names.set(k, set);
  }
  return new Set([...names].filter(([, n]) => n.size >= minNames).map(([k]) => k));
}
const pointKey = (at: [number, number]) => `${at[0].toFixed(5)},${at[1].toFixed(5)}`;

export function complexTokens(complexes: ComplexPoint[]) {
  return new Map(complexes.map((c) => [c.id, new Set(nameTokens(c.name))]));
}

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

export interface CrimeRow {
  ofns: string;
  station: string;
  at: [number, number] | null;
}

type Tally = { major: number; violent: number };

/** Counts by complex and by line, from the year's subway complaints. */
export function countSubwayCrime(rows: CrimeRow[], complexes: (ComplexPoint & { day?: number; we?: number })[]) {
  const tokens = complexTokens(complexes);
  const offices = officePoints(rows);
  const by = new Map<string, Tally>();
  const all: Tally = { major: 0, violent: 0 };
  let matched = 0;
  for (const r of rows) {
    if (!MAJOR.has(r.ofns)) continue;
    const v = VIOLENT.has(r.ofns) ? 1 : 0;
    all.major++;
    all.violent += v;
    const at = r.at && !offices.has(pointKey(r.at)) ? r.at : null;
    const id = matchComplex(r.station, at, complexes, tokens);
    if (!id) continue;
    matched++;
    const c = by.get(id) ?? { major: 0, violent: 0 };
    c.major++;
    c.violent += v;
    by.set(id, c);
  }
  const stations: StationRow[] = complexes.map((c) => {
    const n = by.get(c.id) ?? { major: 0, violent: 0 };
    return [c.id, c.name, c.routes, c.x, c.y, n.major, n.violent, Math.round(yearRides(c) * 1000) / 1000];
  });
  return {
    stations: stations.sort((a, b) => b[5] - a[5] || a[1].localeCompare(b[1])),
    lines: linesOf(stations),
    headline: {
      major: all.major,
      violent: all.violent,
      matched_share: all.major ? Math.round((matched / all.major) * 1000) / 1000 : 0,
    },
  };
}

/** A year's rides at a complex, in millions, from its average weekday and weekend-day entries. */
const yearRides = (c: { day?: number; we?: number }) => ((c.day ?? 0) * WEEKDAYS + (c.we ?? 0) * WEEKEND_DAYS) / 1e6;

/** Each line's stations added up: a station on several lines counts for each. */
function linesOf(stations: StationRow[]): LineRow[] {
  const lines = new Map<string, LineRow>();
  for (const s of stations)
    for (const r of new Set(s[2].split(/\s+/).filter(Boolean))) {
      const l = lines.get(r) ?? [r, 0, 0, 0, 0];
      l[1] += s[5];
      l[2] += s[6];
      l[3] = Math.round((l[3] + s[7]) * 1000) / 1000;
      l[4]++;
      lines.set(r, l);
    }
  return [...lines.values()].sort((a, b) => a[0].localeCompare(b[0]));
}

export const SUBWAY_CRIME_EXPECT: Expectations = {
  major: { range: [1_600, 2_900], why: "NYPD counted 2,160 major felonies in transit in 2025 (2,251 in 2024)" },
  violent: {
    range: [700, 1_900],
    why: "felony assaults alone were about 590 in 2025; with robbery and rape, about 1,000-1,400",
  },
  matched_share: { range: [0.9, 1], why: "nearly every subway complaint names a station" },
};

type FactsIndex = {
  complexes: Record<string, { n: string; r: string; x: number; y: number; day?: number; we?: number }>;
};
const isFacts = (u: unknown): u is FactsIndex =>
  typeof u === "object" && u !== null && "complexes" in u && typeof u.complexes === "object";

/** The station complexes, with their rides, from the published subwayfacts set. */
async function loadComplexes(store: ReturnType<typeof openStore>) {
  const json = async (p: string): Promise<unknown> => {
    const b = await store.get(PUB + p);
    return b ? JSON.parse(new TextDecoder().decode(b)) : undefined;
  };
  const root = decodeRoot(await json("manifest.json"));
  const entry = root.datasets.subwayfacts;
  const index = entry ? decodeDataset(await json(entry.manifest)).files?.index : undefined;
  const facts = index !== undefined ? await json(index) : undefined;
  if (!isFacts(facts)) return undefined;
  return {
    version: entry?.version ?? null,
    complexes: Object.entries(facts.complexes).map(([id, c]) => ({
      id,
      name: c.n,
      routes: c.r,
      x: c.x,
      y: c.y,
      day: c.day,
      we: c.we,
    })),
  };
}

/** The year's subway complaints from both NYPD files, each once. */
async function pullYear(year: number) {
  const where = (c: Record<string, string>) =>
    `prem_typ_desc = '${SUBWAY_PREMISE}' AND ${c.date} >= '${year}-01-01T00:00:00' AND ${c.date} < '${year + 1}-01-01T00:00:00'`;
  const hist = await pull(SUBWAY_CRIME_SOURCES.hist.id, WANT, where);
  // A year that just ended may still be only in the year-to-date file.
  const ytd = await pull(SUBWAY_CRIME_SOURCES.ytd.id, WANT, where);
  const seen = new Set<string>();
  const rows: CrimeRow[] = [];
  for (const r of [...hist.rows, ...ytd.rows]) {
    const k = str(r.key);
    if (k && seen.has(k)) continue;
    if (k) seen.add(k);
    const x = Number(str(r.lon)),
      y = Number(str(r.lat));
    rows.push({
      ofns: str(r.ofns).trim().toUpperCase(),
      station: str(r.station),
      at: Number.isFinite(x) && Number.isFinite(y) && x !== 0 ? [x, y] : null,
    });
  }
  return { rows, as_of: { [SUBWAY_CRIME_SOURCES.hist.id]: hist.stamp, [SUBWAY_CRIME_SOURCES.ytd.id]: ytd.stamp } };
}

export async function buildSubwayCrime(opts: { accept?: boolean; year?: number } = {}) {
  const year = opts.year ?? new Date().getUTCFullYear() - 1;
  const store = openStore();
  const facts = await loadComplexes(store);
  if (!facts) return log("subwaycrime: needs the subwayfacts dataset and its index");
  const { rows, as_of } = await pullYear(year);
  const { stations, lines, headline } = countSubwayCrime(rows, facts.complexes);
  log(`subwaycrime: ${year} headline ${JSON.stringify(headline)}`);
  assertExpected("subwaycrime", headline, SUBWAY_CRIME_EXPECT, opts.accept);
  const body = JSON.stringify({
    v: 1,
    year,
    as_of,
    sources: SUBWAY_CRIME_SOURCES,
    rides_from: facts.version,
    fields: {
      stations: "[complex id, name, routes, lon, lat, major felonies, of them violent, rides a year in millions]",
      lines: "[route, major felonies at its stations, violent, rides a year in millions at its stations, stations]",
    },
    note: "Major felonies: murder, rape, robbery, felony assault, burglary, grand larceny, grand larceny of a car. Violent: the first four. Rides: recent average weekday and weekend-day entries, scaled to a year. A station on several lines counts for each.",
    headline,
    stations,
    lines,
  });
  const rel = `subwaycrime/${hash8(body)}/index.json`;
  if (!(await store.exists(PUB + rel))) await store.put(PUB + rel, body, "application/json");
  const v = await publishDataset(store, {
    dataset: "subwaycrime",
    refreshed_at: new Date().toISOString(),
    source_updated_at: as_of,
    watermark: null,
    inputs: Object.fromEntries(Object.values(SUBWAY_CRIME_SOURCES).map((s) => [s.id, `raw/projects/${s.id}`])),
    years: {},
    breaks: {},
    cubes: {},
    files: { index: rel },
    headline,
    changes: {
      kind: "publish",
      summary: `${headline.major.toLocaleString("en-US")} major felonies in the subway in ${year}, by station and line`,
    },
  });
  log(`subwaycrime: ${stations.length} stations, ${lines.length} lines; ${v}`);
}
