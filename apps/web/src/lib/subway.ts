// What the subway is like from one address (the subway set): the station a person would use, the
// trains running past above ground, the station's elevator, what delays on its lines cost a year,
// crowding and late nights. Pure, so the building page, the home report and the
// tests share it. The pipeline's packages/pipeline/src/sets/subway.ts writes the file.

export interface ElevatorStat {
  n: number;
  avail: number;
  outages: number;
  worst: number;
}
export interface SubwayComplex {
  n: string;
  r: string;
  x: number;
  y: number;
  ada: number;
  st: string;
  g: string[];
  dl: [string, string][];
  late: number;
  lr: string;
  /** Minutes between trains 1 to 5 am on a weeknight, each way, at its best-served station. */
  nw?: number;
  el?: ElevatorStat;
  h?: number[];
  day?: number;
  we?: number;
}
export interface LineDelay {
  apt: number;
  att: number;
  over5: number;
  hours: number;
}
/** [lon, lat, weekday trains, of them 11 pm to 6 am, routes]. */
export type TrackCell = [number, number, number, number, string];
export interface SubwayIndex {
  v: number;
  as_of: {
    schedule: string;
    stations: string;
    elevators: string;
    delays: string;
    ridership: [string, string];
  };
  commute_trips_per_year: number;
  complexes: Record<string, SubwayComplex>;
  lines: Record<string, LineDelay>;
  track: { cell_m: number; cells: TrackCell[] };
  totals?: { elevatorAvail?: number };
}

/** Metres between two [lon, lat] points (equirectangular; good to well under 1% across the city). */
export function metres([x1, y1]: readonly [number, number], [x2, y2]: readonly [number, number]) {
  const k = Math.cos((((y1 + y2) / 2) * Math.PI) / 180);
  return Math.hypot((x2 - x1) * 111_320 * k, (y2 - y1) * 110_540);
}
/** Walking minutes: a straight line stretched by a quarter for streets, at 80 m a minute. */
/** A step-free station only this much farther a walk than the nearest is "about as far": no news. */
export const STEP_FREE_EXTRA_MIN = 5;

export const walkMinutes = (m: number) => Math.max(1, Math.round((m * 1.25) / 80));

/** Above-ground track this close counts as "next to" the building. */
export const TRACK_NEAR_M = 150;
/**
 * A wait this long between trains after 1 am is news on its own. Most of the city waits 20 minutes,
 * stations where lines share track 10; the Staten Island Railway 30 and the far A branches 22 (Nov 2026).
 */
export const NIGHT_WAIT_LONG = 25;
/** From this wait on, a station nearby with trains half again as often is worth saying. */
export const NIGHT_ALT_FROM = 20;
/** A station this close with trains this much more often at night is worth the walk. */
export const NIGHT_ALT_M = 1200;

export interface SubwayFacts {
  /** The station complex a person would walk to (lotfacts' nearest entrance, else the nearest station). */
  home: { id: string; c: SubwayComplex; m: number };
  /** Trains running in the open nearest the building, when within TRACK_NEAR_M. */
  track: { m: number; trains: number; night: number; routes: string[]; structure: string } | null;
  /** When the home station isn't step-free: the nearest fully accessible one. */
  stepFree: { id: string; c: SubwayComplex; m: number } | null;
  /** When trains come rarely (or never) at the home station 1 to 5 am: the nearest one with trains at least half again as often, within NIGHT_ALT_M. */
  nightAlt: { id: string; c: SubwayComplex; m: number } | null;
  /** The home station's routes with delay figures, worst first, and every route's hours for ranking. */
  delays: { route: string; d: LineDelay; rank: number; of: number }[];
  /** The home station's place among all stations by weekday entries (1 = busiest), and its busiest weekday hour. */
  crowd: { rank: number; of: number; day: number; peakHour: number; peak: number; busiest: number } | null;
  /** System-wide elevator availability, for comparison. */
  elevatorAvail: number | null;
  asOf: SubwayIndex["as_of"];
}

const routes = (r: string) => r.split(" ").filter(Boolean);

/** The nearest complex to a point that passes `ok`. */
function nearestWhere(ix: SubwayIndex, p: readonly [number, number], ok: (c: SubwayComplex) => boolean) {
  let best: { id: string; c: SubwayComplex; m: number } | null = null;
  for (const [id, c] of Object.entries(ix.complexes)) {
    if (!ok(c)) continue;
    const m = metres(p, [c.x, c.y]);
    if (!best || m < best.m) best = { id, c, m };
  }
  return best;
}

/**
 * Subway facts for an address at `p`. `homeId` and `homeM` are lotfacts' nearest entrance (its
 * complex id and metres); without them the nearest station's point is used.
 */
export function subwayFacts(
  ix: SubwayIndex,
  p: readonly [number, number],
  homeId?: string | null,
  homeM?: number | null,
): SubwayFacts | null {
  const known = homeId != null ? ix.complexes[homeId] : undefined;
  const home = known
    ? { id: homeId!, c: known, m: homeM ?? metres(p, [known.x, known.y]) }
    : nearestWhere(ix, p, () => true);
  if (!home) return null;

  let track: SubwayFacts["track"] = null;
  for (const [x, y, trains, night, rs] of ix.track.cells) {
    if (Math.abs(y - p[1]) > 0.002 || Math.abs(x - p[0]) > 0.003) continue;
    const m = metres(p, [x, y]);
    if (m <= TRACK_NEAR_M && (!track || m < track.m)) track = { m, trains, night, routes: routes(rs), structure: "" };
  }
  if (track) {
    // The structure word for the line: the nearest above-ground station on one of its routes.
    const st = nearestWhere(
      ix,
      p,
      (c) => c.st !== "Subway" && c.st !== "Open Cut" && routes(c.r).some((r) => track!.routes.includes(r)),
    );
    track.structure = st?.c.st ?? "Elevated";
  }

  // A partly step-free complex counts (Borough Hall/Court St is step-free for some lines): skipping it
  // sent Red Hook to Jay St, twice the walk.
  const stepFree =
    home.c.ada === 1
      ? null
      : nearestWhere(ix, p, (c) => c !== home.c && (c.ada === 1 || (home.c.ada === 0 && c.ada === 2)));
  const hw = home.c.late > 0 ? home.c.nw : undefined;
  const near =
    hw == null || hw >= NIGHT_ALT_FROM
      ? nearestWhere(ix, p, (c) => c.nw != null && (hw == null || c.nw * 1.5 <= hw))
      : null;
  const nightAlt = near && near.m <= NIGHT_ALT_M ? near : null;

  // The J and Z share one row in the MTA's table; rank it once.
  const ranked = Object.entries(ix.lines)
    .filter(([r]) => r !== "Z")
    .sort((a, b) => b[1].hours - a[1].hours);
  const delays = routes(home.c.r)
    .map((route) => {
      const i = ranked.findIndex(([r]) => r === (route === "Z" ? "J" : route));
      return i < 0 ? null : { route, d: ranked[i]![1], rank: i + 1, of: ranked.length };
    })
    .filter((x): x is NonNullable<typeof x> => x != null)
    .sort((a, b) => b.d.hours - a.d.hours);

  let crowd: SubwayFacts["crowd"] = null;
  // No entries means the ridership table doesn't cover the station (the Staten Island Railway), not
  // that nobody rides it.
  // The Staten Island Railway collects fares at St George and Tompkinsville only, so its counts can't
  // be ranked against subway stations.
  const sir = routes(home.c.r).some((r) => r === "SI" || r === "SIR");
  if (!sir && home.c.day != null && home.c.day > 0 && home.c.h) {
    const days = Object.values(ix.complexes)
      .filter((c) => !routes(c.r).some((r) => r === "SI" || r === "SIR"))
      .map((c) => c.day ?? 0)
      .filter((d) => d > 0);
    const rank = days.filter((d) => d > home.c.day!).length + 1;
    let peakHour = 0;
    home.c.h.forEach((v, i) => {
      if (v > home.c.h![peakHour]!) peakHour = i;
    });
    crowd = { rank, of: days.length, day: home.c.day, peakHour, peak: home.c.h[peakHour]!, busiest: Math.max(...days) };
  }
  return {
    home,
    track,
    stepFree,
    nightAlt,
    delays,
    crowd,
    elevatorAvail: ix.totals?.elevatorAvail ?? null,
    asOf: ix.as_of,
  };
}

/** "8 am", "5 pm", "midnight". */
export const hourName = (h: number) => (h === 0 ? "midnight" : h === 12 ? "noon" : h < 12 ? `${h} am` : `${h - 12} pm`);
/** GTFS route ids as riders say them: "GS" is the 42 St Shuttle, "FS" the Franklin Av Shuttle, "H" the Rockaway Park Shuttle, "SI" the Staten Island Railway. */
export const routeLabel = (r: string) =>
  r === "GS" || r === "FS" || r === "H"
    ? "S"
    : r === "SI" || r === "SIR"
      ? "Staten Island Railway"
      : r.replace(/X$/, "");
/** "the A", "the A and C", "the A, C and E". */
export function theLines(rs: string[]) {
  const u = [...new Set(rs.map(routeLabel))];
  if (!u.length) return "";
  return `the ${u.length === 1 ? u[0] : `${u.slice(0, -1).join(", ")} and ${u.at(-1)}`}`;
}

export type LineGroup = "ace" | "bdfm" | "g" | "jz" | "l" | "nqrw" | "one" | "four" | "seven" | "s" | "sir";
const GROUP: Record<string, LineGroup> = {
  A: "ace",
  C: "ace",
  E: "ace",
  B: "bdfm",
  D: "bdfm",
  F: "bdfm",
  M: "bdfm",
  G: "g",
  J: "jz",
  Z: "jz",
  L: "l",
  N: "nqrw",
  Q: "nqrw",
  R: "nqrw",
  W: "nqrw",
  "1": "one",
  "2": "one",
  "3": "one",
  "4": "four",
  "5": "four",
  "6": "four",
  "7": "seven",
  S: "s",
  GS: "s",
  FS: "s",
  H: "s",
  SI: "sir",
  SIR: "sir",
};
/** How a route id is drawn as a bullet: its color group, the letter inside, and whether it's an express run (a diamond). */
export function bulletOf(route: string): { group: LineGroup; text: string; express: boolean; name: string } {
  const express = /^[0-9A-Z]X$/.test(route);
  const base = express ? route.slice(0, -1) : route;
  const group = GROUP[base] ?? "s";
  const text = group === "sir" ? "SIR" : group === "s" ? "S" : base;
  const name = group === "sir" ? "Staten Island Railway" : `${text} train${express ? ", express" : ""}`;
  return { group, text, express, name };
}
/** One bullet per line, in the order given, express runs folded into their line (6X → 6). */
export const distinctLines = (rs: string[]) =>
  [...new Set(rs.filter(Boolean).map(routeLabel))].map((x) => (x === "Staten Island Railway" ? "SIR" : x));
