// A subway station typed by its name ("Flushing Main St", "Atlantic Av", "103 St 6 train"): the
// station complexes it names, from the subway set's map file. Matched on the MTA's own names after
// one normalization (street words and their short forms read the same), never a list of stations.
// Pure, so it is tested without a page; CommandLine opens the station on the Subway map.
import type { StationRow, SubwayMapFile } from "./subwayMap";
import type { Boot } from "./boot";
import { loadManifest, type Places } from "./data";
import { pubJson } from "./pub";
import { parseQuestion } from "./parse";
import { nameParts } from "./placeNames";

/** Each word's short form, as the MTA writes station names: "Street" is St, "Avenue" is Av. */
const SHORT: Record<string, string> = {
  STREET: "ST",
  STR: "ST",
  STS: "ST",
  AVENUE: "AV",
  AVE: "AV",
  AVS: "AV",
  SQUARE: "SQ",
  BOULEVARD: "BLVD",
  PARKWAY: "PKWY",
  PKY: "PKWY",
  CENTER: "CTR",
  CENTRE: "CTR",
  HEIGHTS: "HTS",
  ROAD: "RD",
  PLACE: "PL",
  JUNCTION: "JCT",
  PK: "PARK",
  FORT: "FT",
  MOUNT: "MT",
  TURNPIKE: "TPKE",
  PLZ: "PLAZA",
  SAINT: "ST",
  EAST: "E",
  WEST: "W",
  NORTH: "N",
  SOUTH: "S",
  TERMINAL: "TERM",
  HALL: "HALL",
  AIRPORT: "AIRPORT",
  FIRST: "1",
  SECOND: "2",
  THIRD: "3",
  FOURTH: "4",
  FIFTH: "5",
  SIXTH: "6",
  SEVENTH: "7",
  EIGHTH: "8",
  NINTH: "9",
};
const DROP = new Set(["THE", "AND"]);

/** A name as words in one spelling: "Flushing-Main St" and "flushing main street" are both FLUSHING MAIN ST. */
export function stationWords(s: string): string {
  return s
    .toUpperCase()
    .replace(/['’.]/g, "")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .split(" ")
    .map((w) => w.replace(/^(\d+)(ST|ND|RD|TH)$/, "$1"))
    .map((w) => SHORT[w] ?? w)
    .filter((w) => w && !DROP.has(w))
    .join(" ");
}

/** Words that say a station is meant, around its name: "Atlantic Av station", "the 103 St stop". */
const STATION_WORD = /\b(?:subway|train|metro)?\s*(?:station|stop|stn)\b|\bsubway\b|\btrains?\b|\bline\b/gi;
/** A line named with the station ("86 St Q", "103 St 6 train"), to pick among stations of one name. */
const ROUTE = /^(?:[1-7]|[A-Z]|SIR)$/;
/** Stations farther apart than this are different places to pick from, not one stop. */
const SAME_STOP = 0.004;

export interface StationHit {
  row: StationRow;
  /** The whole name, not only one of its parts ("Atlantic Av" of "Atlantic Av-Barclays Ctr"). */
  whole: boolean;
}

/**
 * The stations a text names, the busiest first. The text must be a station's name, or one part of a
 * name joined with "-" or "/" ("Times Sq" of "Times Sq-42 St"), with any station words and lines
 * around it; anything more ("rats near Union Sq") is a question, not a station. Several stations of
 * one name far apart ("86 St") are all returned, for the person to pick.
 */
export function stationsTyped(text: string, rows: readonly StationRow[]): StationHit[] {
  if (/[?]/.test(text) || text.length > 60) return [];
  const words = stationWords(text.replace(STATION_WORD, " ")).split(" ").filter(Boolean);
  const named = (q: string): StationHit[] => {
    // A bare "1 St" or "Av" is too little to name a station.
    if (q.length < 4 || !/[A-Z]{2}/.test(q)) return [];
    const hits: StationHit[] = [];
    for (const row of rows) {
      if (stationWords(row[1]) === q) hits.push({ row, whole: true });
      else if (row[1].split(/[-/]/).some((p) => stationWords(p) === q)) hits.push({ row, whole: false });
    }
    return hits;
  };
  // The name as typed ("Avenue J"), else with the lines after it taken off ("86 St Q", "103 St 6 train").
  let hits = named(words.join(" "));
  if (!hits.length) {
    const lines: string[] = [];
    const rest = [...words];
    while (rest.length > 1 && ROUTE.test(rest[rest.length - 1]!) && lines.length < 3) lines.unshift(rest.pop()!);
    hits = lines.length ? named(rest.join(" ")).filter((h) => lines.every((r) => h.row[2].split(" ").includes(r))) : [];
  }
  // The busiest first (most lines), a whole name before a part of one.
  return hits.sort(
    (a, b) => b.row[2].split(" ").length - a.row[2].split(" ").length || Number(b.whole) - Number(a.whole),
  );
}

/** Whether the stations found are one stop (one place to open) rather than several to pick from. */
export function oneStop(hits: readonly StationHit[]): boolean {
  if (!hits.length) return false;
  const [x, y] = [hits[0]!.row[3], hits[0]!.row[4]];
  return hits.every((h) => Math.abs(h.row[3] - x) < SAME_STOP && Math.abs(h.row[4] - y) < SAME_STOP);
}

const COUNTY_BORO: Record<string, string> = {
  "061": "Manhattan",
  "005": "Bronx",
  "047": "Brooklyn",
  "081": "Queens",
  "085": "Staten Island",
};
/** Whether the text is one of the neighborhoods an NTA name joins with a hyphen, read as station names are. */
export function namesNeighborhood(text: string, ntaNames: readonly string[]): boolean {
  const typed = stationWords(text);
  return ntaNames.some((n) => nameParts(n).some((x) => stationWords(x) === typed));
}

/** The stations a text names, each with its Subway map link and a label to pick it by; undefined when none. */
export async function stationAsked(text: string, boot: Boot, places: Places) {
  const p = parseQuestion(text, places);
  if (p.patch.layers?.length || p.compare) return undefined;
  if (
    p.place &&
    p.place.kind !== "address" &&
    stationWords(p.place.name.replace(/\s*\([^)]*\)/g, "")) === stationWords(text)
  )
    return undefined;
  // A neighborhood an NTA name joins with a hyphen ("Flushing-Willets Point", "St. George-New
  // Brighton") is that neighborhood, the same as a whole name: never the station named after it.
  if (namesNeighborhood(text, Object.values(places.nta).map((n) => n[0]))) return undefined;
  const m = await loadManifest(boot.root, boot.datasets, "subwayfacts");
  if (!m?.files?.map) return undefined;
  const { subwayMapHref } = await import("./tripAsk");
  const hits = stationsTyped(text, (await pubJson<SubwayMapFile>(m.files.map)).stations);
  if (!hits.length) return undefined;
  const list = oneStop(hits) ? hits.slice(0, 1) : hits.slice(0, 8);
  const { nearestTract } = await import("./namedPlaces");
  // A tract's county (the GEOID's digits 3-5) is its borough.
  const boro = (lon: number, lat: number) => COUNTY_BORO[nearestTract([lon, lat], places)?.slice(2, 5) ?? ""] ?? "";
  return list.map(({ row }) => ({
    href: `${subwayMapHref(row[3], row[4], 16)}#st=${encodeURIComponent(row[0])}`,
    // The borough before the lines, so a long list of lines ("2 3 4 5 B D N Q R") is what a phone cuts off.
    label: `${row[1]}${list.length > 1 && boro(row[3], row[4]) ? `, ${boro(row[3], row[4])}` : ""} (${row[2]})`,
    at: [row[3], row[4]] as [number, number],
  }));
}

/**
 * "When is the next L train at Bedford Av", "next train from Times Sq": the station named after "at"
 * or "from" in a question about trains, or nothing.
 */
export const stationAfterAt = (text: string): string | undefined =>
  /\b(?:trains?|subway|next|arriv\w*|depart\w*|station)\b/i.test(text)
    ? /\b(?:at|from)\s+(?:the\s+)?([^?.!]{3,40}?)(?:\s+station)?\s*[?.!]*$/i.exec(text)?.[1]
    : undefined;
