// What the subway is like from one address, in facts a renter rarely knows before moving in: the
// trains running past above ground (how many on a weekday, how many at night), whether the nearest
// station has a working elevator, what delays on its lines cost a commuter in a year, how crowded
// it is at rush hour, and whether trains stop there late at night. (The MTA's service alerts table
// holds only live incidents for the subway, not planned work, so weekend work is not counted.) Everything comes from the MTA's own published schedule and open data.
//
// One index file: station complexes (keyed by the MTA's complex id, the same id lotfacts' nearest
// entrance carries), lines, and the above-ground track as 30 m cells. The browser finds an
// address's stations and nearest track from the address's point; no per-lot files.
//
// Every build checks its totals against what the MTA publishes about itself (weekday ridership,
// elevator availability, extra journey time, above-ground track length) and refuses to publish
// when a number is far off.
import { mkdir } from "node:fs/promises";
import { config, paths } from "../config";
import { getJson, sh } from "../io/fetch";
import { num, parseCsv, round, str } from "../io/fields";
import { log } from "../log";
import { hash8, openStore, PUB, publishSet } from "../publish/publish";
import { subwayAreas } from "./areas.split";
import { secs, type Table } from "./transit";

export const SUBWAY_SOURCES = {
  stations: { id: "39hk-dx4f", name: "MTA Subway Stations" },
  elevators: { id: "rc78-7x78", name: "MTA NYCT Subway Elevator and Escalator Availability: Beginning 2015" },
  journey: { id: "r7qk-6tcy", name: "MTA Subway Customer Journey-Focused Metrics: Beginning 2015" },
  ridership: { id: "5wq4-mkjj", name: "MTA Subway Hourly Ridership: Beginning 2025" },
} as const;

/** Structures where trains run in the open, loud to the buildings beside them. Open cut is a trench below the street and is left out. */
export const ABOVE = new Set(["Elevated", "Viaduct", "Embankment", "At Grade"]);
/** Track cells, metres on a side. */
export const CELL_M = 30;
/** "Night" trains: passing from 11 pm to 6 am. */
export const NIGHT: [number, number] = [23 * 3600, 6 * 3600];
/** Late-night service at a station: weekday trains leaving 1 to 5 am. */
export const LATE: [number, number] = [1 * 3600, 5 * 3600];
/** A weekday commute both ways, about 250 working days a year. */
export const COMMUTE_TRIPS_PER_YEAR = 500;
/** Ridership modes kept: the subway and the Staten Island Railway (its stations are in the MTA's station list); not the tram. */
export const RIDERSHIP_MODES = ["subway", "staten_island_railway"] as const;
/** Weeks of hourly ridership averaged (the latest full weeks). */
export const RIDERSHIP_WEEKS = 8;

const KX = 111_320 * Math.cos((40.7 * Math.PI) / 180);
const KY = 110_540;
const toM = (lon: number, lat: number): [number, number] => [(lon + 74.3) * KX, (lat - 40.45) * KY];
const fromM = (x: number, y: number): [number, number] => [
  Math.round((x / KX - 74.3) * 1e5) / 1e5,
  Math.round((y / KY + 40.45) * 1e5) / 1e5,
];

type Row = Record<string, unknown>;
type P = [number, number];
const s = (v: unknown): string => (v == null ? "" : str(v) || JSON.stringify(v));
const n = num;

/** Metres off the line a vertex may sit and still be dropped. */
export const SIMPLIFY_M = 6;
const COVER_M = 40;

/** Douglas-Peucker on metre coordinates. */
export function simplify(pts: P[], tol: number): P[] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [x0, y0] = pts[a]!, [x1, y1] = pts[b]!;
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
    let best = -1, bd = tol;
    for (let i = a + 1; i < b; i++) {
      const [x, y] = pts[i]!;
      const d = Math.abs(dy * x - dx * y + x1 * y0 - y1 * x0) / len;
      if (d > bd) { bd = d; best = i; }
    }
    if (best > 0) { keep[best] = 1; stack.push([a, best], [best, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Each route's weekday track as simplified lines of [lon, lat], deduplicating overlaps. */
export function routeLines(feed: { trips: Table; shapes: Table; calendar: Table }): Record<string, P[][]> {
  const weekday = new Set(feed.calendar.filter((c) => c.monday === "1").map((c) => c.service_id!));
  const shapesOf = new Map<string, Set<string>>();
  for (const t of feed.trips) {
    if (!t.shape_id || (weekday.size && !weekday.has(t.service_id!))) continue;
    const r = t.route_id!.replace(/^([0-9A-Z])X$/, "$1");
    (shapesOf.get(r) ?? shapesOf.set(r, new Set()).get(r)!).add(t.shape_id);
  }
  const pts = new Map<string, [number, number, number][]>();
  for (const r of feed.shapes)
    (pts.get(r.shape_id!) ?? pts.set(r.shape_id!, []).get(r.shape_id!)!).push([Number(r.shape_pt_sequence), Number(r.shape_pt_lon), Number(r.shape_pt_lat)]);
  const out: Record<string, P[][]> = {};
  for (const [route, ids] of [...shapesOf].sort(([a], [b]) => a.localeCompare(b))) {
    const lines = [...ids].map((id) => (pts.get(id) ?? []).sort((a, b) => a[0] - b[0]).map(([, lon, lat]) => toM(lon, lat))).filter((l) => l.length > 1).sort((a, b) => b.length - a.length);
    const cell = (x: number, y: number) => `${Math.floor(x / COVER_M)}|${Math.floor(y / COVER_M)}`;
    const drawn = new Set<string>();
    const near = (x: number, y: number) => {
      const cx = Math.floor(x / COVER_M), cy = Math.floor(y / COVER_M);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (drawn.has(`${cx + dx}|${cy + dy}`)) return true;
      return false;
    };
    const kept: P[][] = [];
    for (const l of lines) {
      let run: P[] = [];
      const flush = () => { if (run.length > 1) kept.push(run); run = []; };
      for (let i = 0; i < l.length; i++) {
        const p = l[i]!;
        if (near(p[0], p[1])) { if (run.length) { run.push(p); flush(); } }
        else { if (!run.length && i > 0) run.push(l[i - 1]!); run.push(p); }
      }
      flush();
      for (const p of l) drawn.add(cell(p[0], p[1]));
    }
    out[route] = kept.map((l) => simplify(l, SIMPLIFY_M).map(([x, y]) => fromM(x, y)));
  }
  return out;
}

// ---- The schedule: trains above ground, and late-night service ----------------------------------

export interface Feed {
  stops: Table;
  trips: Table;
  stopTimes: Table;
  shapes: Table;
  calendar: Table;
}

/** One track cell: [lon, lat, weekday trains, of them at night, routes]. */
export type TrackCell = [number, number, number, number, string];

/**
 * Weekday trains through every 30 m of track that runs above ground. A leg between two stops counts
 * when both stations are above ground (a portal between a subway and an elevated station is left
 * out, which errs toward saying less). Trains are counted once per cell, then summed over the cell
 * and its eight neighbours, so both tracks of one structure, and a parallel line beside it, count.
 */
export function aboveGround(feed: Feed, structure: Map<string, string>): TrackCell[] {
  const parent = new Map(feed.stops.map((r) => [r.stop_id!, r.parent_station || r.stop_id!]));
  const pos = new Map(feed.stops.map((r) => [r.stop_id!, toM(Number(r.stop_lon), Number(r.stop_lat))]));
  const weekday = new Set(feed.calendar.filter((c) => c.monday === "1").map((c) => c.service_id!));
  const shape = new Map<string, [number, number][]>();
  {
    const pts = new Map<string, [number, number, number][]>();
    for (const r of feed.shapes)
      (pts.get(r.shape_id!) ?? pts.set(r.shape_id!, []).get(r.shape_id!)!).push([
        Number(r.shape_pt_sequence),
        ...toM(Number(r.shape_pt_lon), Number(r.shape_pt_lat)),
      ]);
    for (const [k, v] of pts)
      shape.set(
        k,
        v.sort((a, b) => a[0] - b[0]).map(([, x, y]) => [x, y]),
      );
  }
  const trips = new Map(feed.trips.filter((t) => weekday.has(t.service_id!)).map((t) => [t.trip_id!, t]));
  const byTrip = new Map<string, { stop: string; t: number; seq: number }[]>();
  for (const st of feed.stopTimes) {
    if (!trips.has(st.trip_id!)) continue;
    (byTrip.get(st.trip_id!) ?? byTrip.set(st.trip_id!, []).get(st.trip_id!)!).push({
      stop: st.stop_id!,
      t: secs(st.departure_time || st.arrival_time!),
      seq: Number(st.stop_sequence),
    });
  }
  // Cell key -> trip index -> night flag; and cell routes.
  const cells = new Map<string, Map<number, boolean>>();
  const routesOf = new Map<string, Set<string>>();
  const key = (x: number, y: number) => `${Math.floor(x / CELL_M)}|${Math.floor(y / CELL_M)}`;
  // A shape's cells between two vertex indexes, every 10 m.
  const legCells = new Map<string, string[]>();
  const cellsAlong = (sid: string, i0: number, i1: number) => {
    const k = `${sid}|${i0}|${i1}`;
    const hit = legCells.get(k);
    if (hit) return hit;
    const pts = shape.get(sid)!;
    const out = new Set<string>();
    for (let i = Math.min(i0, i1); i < Math.max(i0, i1); i++) {
      const [x0, y0] = pts[i]!,
        [x1, y1] = pts[i + 1]!;
      const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 10));
      for (let j = 0; j <= steps; j++) out.add(key(x0 + ((x1 - x0) * j) / steps, y0 + ((y1 - y0) * j) / steps));
    }
    const arr = [...out];
    legCells.set(k, arr);
    return arr;
  };
  // Each stop's nearest vertex on a shape, walking forward (stops come in order along it).
  const snapCache = new Map<string, number[]>();
  const snap = (sid: string, stops: string[]) => {
    const k = `${sid}|${stops.join(",")}`;
    const hit = snapCache.get(k);
    if (hit) return hit;
    const pts = shape.get(sid)!;
    const out: number[] = [];
    let from = 0;
    for (const st of stops) {
      const p = pos.get(st);
      let best = from,
        bd = Infinity;
      if (p)
        for (let i = from; i < pts.length; i++) {
          const d = Math.hypot(pts[i]![0] - p[0], pts[i]![1] - p[1]);
          if (d < bd) {
            bd = d;
            best = i;
          }
        }
      out.push(best);
      from = best;
    }
    snapCache.set(k, out);
    return out;
  };
  let ti = 0;
  for (const [tid, sts] of byTrip) {
    const trip = trips.get(tid)!;
    const sid = trip.shape_id;
    if (!sid || !shape.has(sid)) continue;
    sts.sort((a, b) => a.seq - b.seq);
    const idx = snap(
      sid,
      sts.map((x) => x.stop),
    );
    const me = ti++;
    for (let i = 0; i + 1 < sts.length; i++) {
      const a = structure.get(parent.get(sts[i]!.stop)!),
        b = structure.get(parent.get(sts[i + 1]!.stop)!);
      if (!a || !b || !ABOVE.has(a) || !ABOVE.has(b)) continue;
      const t = sts[i]!.t % 86400;
      const night = t >= NIGHT[0] || t < NIGHT[1];
      for (const c of cellsAlong(sid, idx[i]!, idx[i + 1]!)) {
        (cells.get(c) ?? cells.set(c, new Map()).get(c)!).set(me, night);
        (routesOf.get(c) ?? routesOf.set(c, new Set()).get(c)!).add(trip.route_id!);
      }
    }
  }
  const out: TrackCell[] = [];
  for (const c of [...cells.keys()].sort()) {
    const [cx, cy] = c.split("|").map(Number) as [number, number];
    const seen = new Map<number, boolean>();
    const routes = new Set<string>();
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        const k = `${cx + dx}|${cy + dy}`;
        for (const [t, nt] of cells.get(k) ?? []) seen.set(t, nt);
        for (const r of routesOf.get(k) ?? []) routes.add(r);
      }
    let night = 0;
    for (const v of seen.values()) if (v) night++;
    out.push([...fromM((cx + 0.5) * CELL_M, (cy + 0.5) * CELL_M), seen.size, night, [...routes].sort().join(" ")]);
  }
  return out;
}

/**
 * Weekday trains leaving each station 1 to 5 am, the routes then, and the wait: for each direction the
 * minutes between trains on average over those four hours, and the station's `wait` is the longer of
 * its two directions (a terminal has one). No trains that way, no wait.
 */
export function lateService(feed: Feed): Map<string, { trains: number; routes: string[]; wait: number | null }> {
  const parent = new Map(feed.stops.map((r) => [r.stop_id!, r.parent_station || r.stop_id!]));
  const weekday = new Set(feed.calendar.filter((c) => c.monday === "1").map((c) => c.service_id!));
  const route = new Map(feed.trips.filter((t) => weekday.has(t.service_id!)).map((t) => [t.trip_id!, t.route_id!]));
  const out = new Map<string, { trains: number; routes: Set<string>; dir: Map<string, Set<number>> }>();
  const get = (p: string) => out.get(p) ?? out.set(p, { trains: 0, routes: new Set(), dir: new Map() }).get(p)!;
  for (const st of feed.stops) if (!st.parent_station) get(st.stop_id!);
  for (const st of feed.stopTimes) {
    const r = route.get(st.trip_id!);
    if (!r) continue;
    const t = secs(st.departure_time!) % 86400;
    if (t < LATE[0] || t >= LATE[1]) continue;
    const p = parent.get(st.stop_id!) ?? st.stop_id!;
    const o = get(p);
    o.trains++;
    o.routes.add(r);
    // Platform stop ids end in N or S; the same minute twice (two weekday calendars) is one train.
    const d = st.stop_id!.slice(-1);
    (o.dir.get(d) ?? o.dir.set(d, new Set()).get(d)!).add(t);
  }
  const span = (LATE[1] - LATE[0]) / 60;
  return new Map(
    [...out].map(([k, v]) => {
      const waits = [...v.dir.values()].filter((x) => x.size).map((x) => span / x.size);
      return [k, { trains: v.trains, routes: [...v.routes].sort(), wait: waits.length ? Math.round(Math.max(...waits)) : null }];
    }),
  );
}

// ---- Elevators -------------------------------------------------------------------------------

export interface ElevatorStat {
  /** Elevators reported. */
  n: number;
  /** Share of hours all of them together were working, over the window (0 to 1). */
  avail: number;
  /** Outages the MTA didn't plan, in the window. */
  outages: number;
  /** The worst one's availability. */
  worst: number;
}

/** Elevators only (escalators left out): hours available over total hours, by station complex, over the months given. */
export function elevatorStats(rows: Row[]): Map<string, ElevatorStat> {
  const by = new Map<string, Map<string, { up: number; all: number; out: number }>>();
  for (const r of rows) {
    if (!/elevator/i.test(s(r.equipment_type))) continue;
    const cx = s(r.station_complex_mrn).trim();
    const eq = s(r.equipment_code).trim();
    const up = n(r._24_hour_hours_available),
      all = n(r._24_hour_total_hours);
    if (!cx || !eq || up == null || !all) continue;
    const m = by.get(cx) ?? by.set(cx, new Map()).get(cx)!;
    const e = m.get(eq) ?? m.set(eq, { up: 0, all: 0, out: 0 }).get(eq)!;
    e.up += Math.min(up, all);
    e.all += all;
    e.out += n(r.unscheduled_outages) ?? 0;
  }
  const out = new Map<string, ElevatorStat>();
  for (const [cx, m] of by) {
    let up = 0,
      all = 0,
      outages = 0,
      worst = 1;
    for (const e of m.values()) {
      up += e.up;
      all += e.all;
      outages += e.out;
      worst = Math.min(worst, e.up / e.all);
    }
    out.set(cx, { n: m.size, avail: round(up / all, 4), outages, worst: round(worst, 4) });
  }
  return out;
}

// ---- Delays by line --------------------------------------------------------------------------

/** The MTA's line names in its performance tables -> GTFS route ids. */
export function routesOfLine(line: string): string[] {
  const l = line.trim().toUpperCase();
  if (l === "JZ" || l === "J/Z") return ["J", "Z"];
  if (/^S\s*42|^GS$|^S$/.test(l)) return ["GS"];
  if (/^S\s*F|^FS$/.test(l)) return ["FS"];
  if (/^S\s*R|^H$/.test(l)) return ["H"];
  if (/^W$/.test(l)) return ["W"];
  return /^[A-Z0-9]$/.test(l) ? [l] : [];
}

export interface LineDelay {
  /** Minutes a rider waits on the platform beyond the schedule, per trip, at rush hour. */
  apt: number;
  /** Minutes a trip runs beyond the schedule once on the train. */
  att: number;
  /** Share of rush-hour trips that ran 5 or more minutes over. */
  over5: number;
}

/** Rush-hour extra minutes per trip by route, weighted by riders, over the months given. */
export function lineDelays(rows: Row[]): Map<string, LineDelay> {
  const acc = new Map<string, { p: number; apt: number; att: number; o5: number }>();
  for (const r of rows) {
    if (s(r.period).toLowerCase() !== "peak") continue;
    const p = n(r.num_passengers),
      apt = n(r.additional_platform_time),
      att = n(r.additional_train_time),
      o5 = n(r.over_five_mins_perc);
    if (!p || apt == null || att == null) continue;
    // The shuttles run a few stops on a fixed loop; their figures (some below schedule) would only skew the ranking.
    for (const route of routesOfLine(s(r.line)).filter((x) => !SHUTTLES.has(x))) {
      const a = acc.get(route) ?? acc.set(route, { p: 0, apt: 0, att: 0, o5: 0 }).get(route)!;
      a.p += p;
      a.apt += apt * p;
      a.att += att * p;
      a.o5 += (o5 ?? 0) * p;
    }
  }
  return new Map(
    [...acc].map(([k, a]) => [
      k,
      { apt: round(a.apt / a.p, 2), att: round(a.att / a.p, 2), over5: round(a.o5 / a.p, 3) },
    ]),
  );
}

export const SHUTTLES = new Set(["GS", "FS", "H"]);

/** Hours a year a weekday commuter both ways loses to delays on a line: (platform + train extra minutes) x trips / 60. */
export const hoursLost = (d: LineDelay) => round(((d.apt + d.att) * COMMUTE_TRIPS_PER_YEAR) / 60, 1);

// ---- Crowding --------------------------------------------------------------------------------

export interface Crowd {
  /** Average weekday entries in each hour, 0 to 23. */
  hours: number[];
  /** Average weekday entries in a day. */
  day: number;
  /** Average Saturday-and-Sunday entries in a day. */
  weekend: number;
}

/**
 * Hourly entries by station complex from rows of { station_complex_id, dow, hh, n } summed over a
 * window with `weekdays` weekdays and `weekendDays` weekend days (dow 0 is Sunday, as SoQL counts).
 */
export function crowding(rows: Row[], weekdays: number, weekendDays: number): Map<string, Crowd> {
  const out = new Map<string, Crowd>();
  for (const r of rows) {
    const cx = s(r.station_complex_id).trim();
    const dow = n(r.dow),
      hh = n(r.hh),
      v = n(r.n);
    if (!cx || dow == null || hh == null || v == null || hh < 0 || hh > 23) continue;
    const c = out.get(cx) ?? out.set(cx, { hours: Array(24).fill(0), day: 0, weekend: 0 }).get(cx)!;
    if (dow >= 1 && dow <= 5) {
      c.hours[hh]! += v / weekdays;
      c.day += v / weekdays;
    } else c.weekend += v / weekendDays;
  }
  for (const c of out.values()) {
    c.hours = c.hours.map((x) => Math.round(x));
    c.day = Math.round(c.day);
    c.weekend = Math.round(c.weekend);
  }
  return out;
}

// ---- Checks against the MTA's own totals -----------------------------------------------------

export interface Totals {
  stations: number;
  aboveStations: number;
  trackKm: number;
  weekdayRiders: number;
  elevatorAvail: number;
  elevators: number;
  apt: number;
  matchedElevators: number;
  matchedRidership: number;
  lines: number;
}

/** Problems with a build, empty when every total is near what the MTA publishes. */
export function checkTotals(t: Totals): string[] {
  const bad: string[] = [];
  const want = (ok: boolean, msg: string) => ok || bad.push(msg);
  // 496 station rows (one per line served at a complex: 472 stations counted the MTA's way, more counted this way).
  want(t.stations >= 470 && t.stations <= 520, `stations ${t.stations}, expected about 496`);
  want(
    t.aboveStations >= 150 && t.aboveStations <= 200,
    `above-ground stations ${t.aboveStations}, expected about 174`,
  );
  // About 40% of the system's 245 route-miles (394 km) run above ground; cells are shared by both directions and parallel lines.
  want(t.trackKm >= 60 && t.trackKm <= 260, `above-ground track ${t.trackKm} km`);
  // The MTA's reported average weekday subway ridership in 2025 and 2026: about 3.5 to 4.3 million.
  want(
    t.weekdayRiders >= 3_000_000 && t.weekdayRiders <= 4_800_000,
    `weekday riders ${t.weekdayRiders}, expected 3 to 4.8 million`,
  );
  // The MTA's dashboard: subway elevator availability around 96 to 97 percent.
  want(t.elevatorAvail >= 0.9 && t.elevatorAvail <= 0.995, `elevator availability ${t.elevatorAvail}`);
  want(t.elevators >= 300 && t.elevators <= 450, `elevators ${t.elevators}, expected about 350 to 400`);
  // Additional platform time, system rush hour: roughly 1 to 1.5 minutes in recent years.
  want(t.apt >= 0.3 && t.apt <= 3, `rush-hour extra platform time ${t.apt} min`);
  want(
    t.matchedElevators >= 0.95,
    `only ${Math.round(t.matchedElevators * 100)}% of elevator stations matched a station`,
  );
  want(t.matchedRidership >= 0.95, `only ${Math.round(t.matchedRidership * 100)}% of ridership rows matched a station`);
  want(t.lines >= 20, `delays for ${t.lines} routes`);
  return bad;
}

// ---- Pulls -----------------------------------------------------------------------------------

/** Every row of a SoQL query on the state's portal, paged, kept under raw/subway by its query. */
async function soql(id: string, params: Record<string, string>): Promise<{ rows: Row[]; stamp: string }> {
  const meta = await getJson<{ rowsUpdatedAt: number }>(new URL(`${config.socrata.nysDomain}/api/views/${id}.json`), { timeoutMs: 180_000 });
  const stamp = new Date(meta.rowsUpdatedAt * 1000).toISOString().slice(0, 10);
  const dir = paths.raw("subway", id);
  await mkdir(dir, { recursive: true });
  const file = `${dir}/${stamp}-${hash8(JSON.stringify(params))}.json`;
  if (await Bun.file(file).exists()) return { rows: (await Bun.file(file).json()) as Row[], stamp };
  const rows: Row[] = [];
  for (let offset = 0; ; offset += 50000) {
    const u = new URL(`${config.socrata.nysDomain}/resource/${id}.json`);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    u.searchParams.set("$limit", "50000");
    u.searchParams.set("$offset", String(offset));
    const page = await getJson<Row[]>(u, { timeoutMs: 180_000 });
    rows.push(...page);
    if (page.length < 50000) break;
  }
  await Bun.write(file, JSON.stringify(rows));
  log(`subway: ${id} ${rows.length.toLocaleString()} rows`);
  return { rows, stamp };
}

const maxOf = async (id: string, col: string) => {
  const u = new URL(`${config.socrata.nysDomain}/resource/${id}.json`);
  u.searchParams.set("$select", `max(${col}) AS m`);
  const [r] = await getJson<{ m?: string }[]>(u, { timeoutMs: 180_000 });
  if (!r?.m) throw new Error(`subway: ${id} has no ${col}`);
  return r.m.slice(0, 10);
};
const monthsBack = (iso: string, k: number) => {
  const d = new Date(`${iso.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - k);
  return d.toISOString().slice(0, 10);
};
const daysBack = (iso: string, k: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) - k * 86400_000).toISOString().slice(0, 10);

async function readGtfs(): Promise<{ feed: Feed; stamp: string }> {
  const dir = paths.raw("transit", "gtfs_subway");
  await mkdir(dir, { recursive: true });
  const res = await fetch(config.transit.gtfsSubway, { signal: AbortSignal.timeout(300_000) });
  if (!res.ok) throw new Error(`gtfs: HTTP ${res.status}`);
  const body = new Uint8Array(await res.arrayBuffer());
  const sha = hash8(body);
  const out = `${dir}/${sha}`;
  if (!(await Bun.file(`${out}/shapes.txt`).exists())) {
    await mkdir(out, { recursive: true });
    await Bun.write(`${dir}/${sha}.zip`, body);
    await sh(["unzip", "-o", "-q", `${dir}/${sha}.zip`, "-d", out], { quiet: true });
  }
  const t = async (name: string) => parseCsv(await Bun.file(`${out}/${name}`).text());
  const info = (await Bun.file(`${out}/feed_info.txt`).exists()) ? await t("feed_info.txt") : [];
  return {
    feed: {
      stops: await t("stops.txt"),
      trips: await t("trips.txt"),
      stopTimes: await t("stop_times.txt"),
      shapes: await t("shapes.txt"),
      calendar: await t("calendar.txt"),
    },
    stamp: info[0]?.feed_start_date || sha,
  };
}

// ---- The build -------------------------------------------------------------------------------

/** One station complex in the index. */
export interface ComplexOut {
  /** Name, daytime routes ("A C E"), lon, lat. */
  n: string;
  r: string;
  x: number;
  y: number;
  /** 1 fully accessible, 2 partly (one direction or some platforms), 0 not. */
  ada: number;
  /** "Subway", "Elevated", ... the structure of its first station. */
  st: string;
  /** GTFS parent stop ids, for the live arrivals. */
  g: string[];
  /** Direction labels: [northbound, southbound] for each GTFS id, in g's order. */
  dl: [string, string][];
  /** Weekday trains leaving 1 to 5 am, all directions, and the routes then. */
  late: number;
  lr: string;
  /** Minutes between trains 1 to 5 am on a weeknight, each way, at the complex's best-served station. */
  nw?: number;
  el?: ElevatorStat;
  /** Average weekday entries by hour, a weekday, and a weekend day. */
  h?: number[];
  day?: number;
  we?: number;
}

export async function buildSubway() {
  const src = SUBWAY_SOURCES;
  const [{ feed, stamp: gtfs }, st] = await Promise.all([readGtfs(), soql(src.stations.id, { $order: "station_id" })]);

  // Stations by GTFS id, and complexes.
  const structure = new Map<string, string>();
  const complexes: Record<string, ComplexOut> = {};
  const gtfsToComplex = new Map<string, string>();
  for (const r of st.rows) {
    const g = s(r.gtfs_stop_id).trim(),
      cx = s(r.complex_id).trim();
    if (!g || !cx) continue;
    structure.set(g, s(r.structure).trim());
    gtfsToComplex.set(g, cx);
    const ada =
      s(r.ada).trim() === "1" ? 1 : s(r.ada).trim() === "2" || s(r.ada_northbound) !== s(r.ada_southbound) ? 2 : 0;
    const c = complexes[cx];
    const routes = new Set([...(c?.r ?? "").split(" "), ...s(r.daytime_routes).split(" ")].filter(Boolean));
    complexes[cx] = {
      n: c?.n ?? s(r.stop_name).trim(),
      r: [...routes].sort().join(" "),
      x: c?.x ?? round(Number(r.gtfs_longitude), 5),
      y: c?.y ?? round(Number(r.gtfs_latitude), 5),
      // A complex is as accessible as its best station; partly when stations differ.
      ada: c ? (c.ada === ada ? ada : Math.max(c.ada, ada) === 1 ? 2 : Math.max(c.ada, ada)) : ada,
      st: c?.st ?? s(r.structure).trim(),
      g: [...(c?.g ?? []), g],
      dl: [...(c?.dl ?? []), [s(r.north_direction_label).trim(), s(r.south_direction_label).trim()]],
      late: 0,
      lr: "",
    };
  }

  // The schedule.
  const track = aboveGround(feed, structure);
  const late = lateService(feed);
  for (const [g, v] of late) {
    const cx = gtfsToComplex.get(g);
    const c = cx ? complexes[cx] : undefined;
    if (!c) continue;
    c.late += v.trains;
    if (v.wait != null) c.nw = c.nw == null ? v.wait : Math.min(c.nw, v.wait);
    c.lr = [...new Set([...c.lr.split(" "), ...v.routes].filter(Boolean))].sort().join(" ");
  }

  // Elevators, the last 12 months.
  const elEnd = await maxOf(src.elevators.id, "month");
  const el = await soql(src.elevators.id, {
    $select:
      "station_complex_mrn, equipment_code, equipment_type, unscheduled_outages, _24_hour_hours_available, _24_hour_total_hours",
    $where: `month >= '${monthsBack(elEnd, 11)}' AND equipment_type = 'Elevator'`,
  });
  const els = elevatorStats(el.rows);
  let elMatched = 0,
    elUp = 0,
    elAll = 0,
    elN = 0;
  for (const [cx, v] of els) {
    elN += v.n;
    elUp += v.avail * v.n;
    elAll += v.n;
    if (complexes[cx]) {
      complexes[cx].el = v;
      elMatched++;
    }
  }

  // Delays, the last 12 months.
  const jEnd = await maxOf(src.journey.id, "month");
  const jr = await soql(src.journey.id, { $where: `month >= '${monthsBack(jEnd, 11)}'` });
  const delays = lineDelays(jr.rows);
  const sysApt = (() => {
    let p = 0,
      a = 0;
    for (const r of jr.rows)
      if (s(r.period) === "peak" && n(r.num_passengers) && n(r.additional_platform_time) != null) {
        p += n(r.num_passengers)!;
        a += n(r.additional_platform_time)! * n(r.num_passengers)!;
      }
    return p ? round(a / p, 2) : 0;
  })();

  // Crowding: the latest full weeks of hourly entries, by weekday and hour.
  const rEnd = await maxOf(src.ridership.id, "transit_timestamp");
  // End (exclusive) on the latest Monday at or before the newest day, so the window is whole weeks.
  const endDay = new Date(`${rEnd}T00:00:00Z`);
  while (endDay.getUTCDay() !== 1) endDay.setUTCDate(endDay.getUTCDate() - 1);
  const to = endDay.toISOString().slice(0, 10);
  const from = daysBack(to, RIDERSHIP_WEEKS * 7);
  // One query a day: a whole window grouped at once times out on the portal (48 million rows).
  const days = Array.from({ length: RIDERSHIP_WEEKS * 7 }, (_, i) => daysBack(to, RIDERSHIP_WEEKS * 7 - i));
  const rdRows: Row[] = [];
  let rdStamp = "";
  for (let i = 0; i < days.length; i += 4) {
    const batch = await Promise.all(
      days.slice(i, i + 4).map(async (day) => {
        const r = await soql(src.ridership.id, {
          $select: "station_complex_id, date_extract_hh(transit_timestamp) AS hh, sum(ridership) AS n",
          $where: `transit_mode in(${RIDERSHIP_MODES.map((m) => `'${m}'`).join(",")}) AND transit_timestamp >= '${day}T00:00:00' AND transit_timestamp < '${daysBack(day, -1)}T00:00:00'`,
          $group: "station_complex_id, hh",
        });
        const dow = new Date(`${day}T12:00:00Z`).getUTCDay();
        return { rows: r.rows.map((x) => ({ ...x, dow })), stamp: r.stamp };
      }),
    );
    for (const b of batch) {
      rdRows.push(...b.rows);
      rdStamp = b.stamp;
    }
  }
  const rd = { rows: rdRows, stamp: rdStamp };
  const crowd = crowding(rd.rows, RIDERSHIP_WEEKS * 5, RIDERSHIP_WEEKS * 2);
  let riders = 0,
    rdMatched = 0;
  for (const [cx, c] of crowd) {
    riders += c.day;
    const k = complexes[cx];
    if (!k) continue;
    rdMatched++;
    k.h = c.hours;
    k.day = c.day;
    k.we = c.weekend;
  }


  const cells = track.length;
  const totals: Totals = {
    stations: st.rows.length,
    aboveStations: [...structure.values()].filter((v) => ABOVE.has(v)).length,
    trackKm: Math.round((cells * CELL_M) / 1000),
    weekdayRiders: riders,
    elevatorAvail: elAll ? round(elUp / elAll, 4) : 0,
    elevators: elN,
    apt: sysApt,
    matchedElevators: els.size ? elMatched / els.size : 0,
    matchedRidership: crowd.size ? rdMatched / crowd.size : 0,
    lines: delays.size,
  };
  log(
    `subway totals: ${JSON.stringify(totals)}`,
  );
  const bad = checkTotals(totals);
  if (bad.length) throw new Error(`subway: not published, totals are off: ${bad.join("; ")}`);

  const lines: Record<string, LineDelay & { hours: number }> = {};
  for (const [r, d] of delays) lines[r] = { ...d, hours: hoursLost(d) };
  const index = {
    v: 1,
    as_of: {
      schedule: gtfs,
      stations: st.stamp,
      elevators: elEnd.slice(0, 7),
      delays: jEnd.slice(0, 7),
      ridership: [from, daysBack(to, 1)],
    },
    sources: src,
    commute_trips_per_year: COMMUTE_TRIPS_PER_YEAR,
    complexes,
    lines,
    /** Above-ground track: [lon, lat, weekday trains, of them 11 pm to 6 am, routes], one per 30 m cell. */
    track: { cell_m: CELL_M, cells: track },
    totals,
  };
  const body = JSON.stringify(index);
  const store = openStore();
  const rel = `subwayfacts/${hash8(body)}/index.json`;
  if (!(await store.exists(PUB + rel))) await store.put(PUB + rel, body, "application/json");
  // The Subway map layer: each route's track, and the complexes as points with their GTFS ids (for
  // the live arrivals a tapped station shows).
  const map = {
    v: 1,
    lines: routeLines(feed),
    /** [complex id, name, routes, lon, lat, GTFS parent ids, direction labels per id, late-night routes]. */
    stations: Object.entries(complexes).map(([id, c]) => [id, c.n, c.r, c.x, c.y, c.g, c.dl, c.lr]),
  };
  const mapBody = JSON.stringify(map);
  const mapRel = `subwayfacts/${hash8(mapBody)}/map.json`;
  if (!(await store.exists(PUB + mapRel))) await store.put(PUB + mapRel, mapBody, "application/json");
  const v = await publishSet(store, {
    dataset: "subwayfacts",
    source_updated_at: { gtfs_subway: gtfs, stations: st.stamp, elevators: el.stamp, journey: jr.stamp, ridership: rd.stamp },
    files: { index: rel, map: mapRel, ...(await subwayAreas(store, index)) },
    headline: { complexes: Object.keys(complexes).length, track_cells: cells, weekday_riders: riders },
    changes: {
      kind: "publish",
      summary: `Subway facts for ${Object.keys(complexes).length} station complexes: elevators, delays, crowding, late nights and trains above ground`,
    },
  });
  log(
    `subway: ${Object.keys(complexes).length} complexes, ${cells} track cells (${body.length.toLocaleString()} bytes); ${v}`,
  );
}
