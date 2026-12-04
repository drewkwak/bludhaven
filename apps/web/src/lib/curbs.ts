// Street cleaning on the map (the asp set, ADR 0033): every curb with a cleaning sign as a line
// through its signs, colored by whether a car can stay there now. Pure helpers here; the loading is
// in features/park/load. Times are New York's (lib/asp).
import { aspTileKey, ASP_TILE_M, type AspSide } from "@bludhaven/schema/asp";
import { footXY } from "@bludhaven/schema/footprints";
import { m } from "../paraglide/messages.js";
import { addDays, aspVerdict, clock, dayWord, metresTo, weekday, type AspVerdict, type AspWindow, type NyTime } from "./asp";

/** The zoom the curbs draw from: closer than this a city block is a few pixels. */
export const CURB_ZOOM = 15;
/** Most tiles the map reads for one view (a 3 × 3 block of 1 km tiles). */
export const CURB_MAX_TILES = 9;
/** Within this many hours of the next cleaning, a curb that's free now is "move soon". */
export const SOON_H = 18;

/** 0: cleaning now, move the car. 1: cleaning within SOON_H hours. 2: free for longer. */
export type CurbState = 0 | 1 | 2;

const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
/** Minutes from now to the start of a window. */
export const minsTo = (w: AspWindow, now: NyTime) => daysBetween(now.day, w.day) * 1440 + w.start - now.min;

export function curbState(v: AspVerdict, now: NyTime): CurbState {
  if (v.kind === "move") return 0;
  return v.next && minsTo(v.next, now) < SOON_H * 60 ? 1 : 2;
}

/** Looking ahead to a later time, a cleaning within this many hours after it is "soon after". */
export const AFTER_H = 4;

/** When the car would be left until: now, tonight, tomorrow morning or tomorrow noon. */
export type Horizon = "now" | "tonight" | "morning" | "noon";
export interface HorizonAt {
  id: Horizon;
  /** "Tonight 8 PM", "Tomorrow 7 AM". */
  label: string;
  /** For a phone's narrow buttons: "8 PM", "Tue 7 AM". */
  short: string;
  at: NyTime;
}

const at = (day: string, min: number): NyTime => ({ day, dow: new Date(`${day}T12:00:00Z`).getUTCDay(), min });

/** The times a parked car could be left until, from now (tonight only while it's before 8 PM). */
export function horizons(now: NyTime): HorizonAt[] {
  const out: HorizonAt[] = [{ id: "now", label: m.side_park_h_now(), short: m.side_park_h_now(), at: now }];
  if (now.min < 20 * 60)
    out.push({ id: "tonight", label: m.side_park_h_tonight({ time: clock(20 * 60) }), short: clock(20 * 60), at: at(now.day, 20 * 60) });
  // Before 7 AM, "the morning" is this one.
  const day = now.min < 7 * 60 ? now.day : addDays(now.day, 1);
  const w = dayWord(day, now.day);
  const name = w[0]!.toUpperCase() + w.slice(1);
  const dow = weekday(at(day, 0).dow, "short");
  for (const [id, min] of [["morning", 7 * 60], ["noon", 12 * 60]] as const)
    out.push({ id, label: m.side_park_at({ day: name, time: clock(min) }), short: m.side_park_at({ day: dow, time: clock(min) }), at: at(day, min) });
  return out;
}

/**
 * A curb's color for a car parked now and left until `until`: 0 cleaning before then (or now), 1
 * cleaning within AFTER_H hours after, 2 fine past then. Until now, it's curbState.
 */
export function curbStateUntil(v: AspVerdict, now: NyTime, until: NyTime): CurbState {
  const ahead = daysBetween(now.day, until.day) * 1440 + until.min - now.min;
  if (ahead <= 0) return curbState(v, now);
  if (v.kind === "move") return 0;
  if (!v.next) return 2;
  const gap = minsTo(v.next, now) - ahead;
  return gap < 0 ? 0 : gap < AFTER_H * 60 ? 1 : 2;
}

/** The 1 km tiles covering a box, or none when it would take more than `max`. */
export function tilesInBox(w: number, s: number, e: number, n: number, max = CURB_MAX_TILES): string[] {
  const [x0, y0] = footXY(w, s);
  const [x1, y1] = footXY(e, n);
  const tx0 = Math.floor(x0 / ASP_TILE_M);
  const tx1 = Math.floor(x1 / ASP_TILE_M);
  const ty0 = Math.floor(y0 / ASP_TILE_M);
  const ty1 = Math.floor(y1 / ASP_TILE_M);
  if ((tx1 - tx0 + 1) * (ty1 - ty0 + 1) > max) return [];
  const out: string[] = [];
  for (let tx = tx0; tx <= tx1; tx++) for (let ty = ty0; ty <= ty1; ty++) out.push(aspTileKey(tx, ty));
  return out;
}

const M_X = 84_421;
const M_Y = 111_035;
/** Which way each side lies, east and north positive. */
const COMPASS: Record<string, [number, number]> = { E: [1, 0], W: [-1, 0], N: [0, 1], S: [0, -1] };

/** Each entry's stretch along its block's middle line (lo to hi, metres) and that line's axis. */
function blockAxes(sides: readonly AspSide[]) {
  const blocks = new Map<string, number[]>();
  sides.forEach((sd, i) => {
    const k = `${sd[1]}|${sd[2]}|${[sd[3], sd[4]].sort().join("|")}`;
    blocks.set(k, [...(blocks.get(k) ?? []), i]);
  });
  const out: { lo: number; hi: number; mx: number; my: number; ux: number; uy: number }[] = [];
  for (const idx of blocks.values()) {
    const ps = idx.flatMap((i) => sides[i]![7].map(([lon, lat]) => [lon * M_X, lat * M_Y] as const));
    const mx = ps.reduce((a, q) => a + q[0], 0) / ps.length;
    const my = ps.reduce((a, q) => a + q[1], 0) / ps.length;
    let sxx = 0;
    let syy = 0;
    let sxy = 0;
    for (const [x, y] of ps) {
      sxx += (x - mx) ** 2;
      syy += (y - my) ** 2;
      sxy += (x - mx) * (y - my);
    }
    const th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    const [ux, uy] = [Math.cos(th), Math.sin(th)];
    for (const i of idx) {
      const ts = sides[i]![7].map(([lon, lat]) => (lon * M_X - mx) * ux + (lat * M_Y - my) * uy);
      let [lo, hi] = [Math.min(...ts), Math.max(...ts)];
      // One sign: a short stretch around it, so it can be seen and tapped.
      if (hi - lo < 8) [lo, hi] = [(lo + hi) / 2 - 6, (lo + hi) / 2 + 6];
      out[i] = { lo, hi, mx, my, ux, uy };
    }
  }
  return out;
}

/**
 * Where a block's curbs go on a map: the street's middle line (the main axis of every sign on the
 * block, both sides), each side's stretch along it, and which way to push it off the middle (1 is to
 * the right of the line's direction, -1 the left), from the side DOT names. DOT's sign positions
 * can't be trusted for the side: on avenues both sides' signs often sit on the same spot.
 */
export function curbGeometry(sides: readonly AspSide[]): { line: [number, number][]; o: 1 | -1 }[] {
  return blockAxes(sides).map(({ lo, hi, mx, my, ux, uy }, i) => {
    const at = (t: number): [number, number] => [
      Math.round(((mx + t * ux) / M_X) * 1e6) / 1e6,
      Math.round(((my + t * uy) / M_Y) * 1e6) / 1e6,
    ];
    // The right of the direction lo → hi is (uy, -ux).
    const c = COMPASS[sides[i]![5]] ?? [0, 0];
    const right = uy * c[0] - ux * c[1];
    return { line: [at(lo), at(hi)], o: right < 0 ? -1 : 1 };
  });
}

/**
 * One entry per stretch of curb: entries for the same side of a block whose stretches overlap would
 * draw on top of each other, so one couldn't be seen or tapped. They're joined, with every rule of
 * each (a car there has to follow all the signs around it) and all their signs.
 */
export function mergeSides(sides: readonly AspSide[]): AspSide[] {
  const ax = blockAxes(sides);
  const groups = new Map<string, number[]>();
  sides.forEach((sd, i) => {
    const k = `${sd[1]}|${sd[2]}|${[sd[3], sd[4]].sort().join("|")}|${sd[5]}`;
    groups.set(k, [...(groups.get(k) ?? []), i]);
  });
  const out: AspSide[] = [];
  for (const idx of groups.values()) {
    idx.sort((a, b) => ax[a]!.lo - ax[b]!.lo);
    let cur: { sd: AspSide; hi: number } | null = null;
    for (const i of idx) {
      const sd = sides[i]!;
      if (cur && ax[i]!.lo < cur.hi) {
        const rules = [...cur.sd[6]];
        for (const r of sd[6]) if (!rules.some((q) => q.join() === r.join())) rules.push(r);
        cur.sd = [cur.sd[0], cur.sd[1], cur.sd[2], cur.sd[3], cur.sd[4], cur.sd[5], rules, [...cur.sd[7], ...sd[7]]];
        cur.hi = Math.max(cur.hi, ax[i]!.hi);
        out[out.length - 1] = cur.sd;
      } else {
        cur = { sd, hi: ax[i]!.hi };
        out.push(sd);
      }
    }
  }
  return out;
}

/**
 * The curbs as map features: a line along the street's middle for each stretch, with `o` the side
 * to draw it on (RentMap offsets it), `id` its index in `sides` and `t` its CurbState for a car
 * left there until `until` (now by default).
 */
export function curbFeatures(sides: readonly AspSide[], now: NyTime, until: NyTime = now) {
  const geo = curbGeometry(sides);
  return {
    type: "FeatureCollection" as const,
    features: sides.map((sd, i) => ({
      type: "Feature" as const,
      id: i,
      properties: { t: curbStateUntil(aspVerdict(sd[6], now), now, until), o: geo[i]!.o },
      geometry: { type: "LineString" as const, coordinates: geo[i]!.line },
    })),
  };
}

/** Minutes a car parked now can stay: 0 while cleaning is on, Infinity with none in two weeks. */
export function stayMins(v: AspVerdict, now: NyTime): number {
  if (v.kind === "move") return 0;
  return v.next ? minsTo(v.next, now) : Infinity;
}

/** One curb near a spot, with how long a car parked there now can stay. */
export interface NearCurb {
  side: AspSide;
  v: AspVerdict;
  stay: number;
  /** Metres from the spot. */
  m: number;
}

/**
 * The curbs within `r` metres of a spot, longest stay first (nearest first among equals), at most
 * `max`: where to park to leave the car longest, and the move-by time for any one of them.
 */
export function curbsByStay(sides: readonly AspSide[], lon: number, lat: number, now: NyTime, r = 200, max = 8): NearCurb[] {
  const out: NearCurb[] = [];
  for (const side of sides) {
    const m = metresTo(lon, lat, side[7]);
    if (m > r) continue;
    const v = aspVerdict(side[6], now);
    out.push({ side, v, stay: stayMins(v, now), m });
  }
  return out.sort((a, b) => (a.stay === b.stay ? a.m - b.m : b.stay - a.stay)).slice(0, max);
}

/** Today and tomorrow, for the card. */
export const nextTwoDays = (now: NyTime) => [now.day, addDays(now.day, 1)] as const;

/** A calendar file for the next cleaning, with an alert an hour before (QA-241: with its time zone). */
export function remindIcs(w: AspWindow, where: string, url: string, stamp: Date): string {
  const d = w.day.replace(/-/g, "");
  const hm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}${String(m % 60).padStart(2, "0")}00`;
  const end = w.end >= 1440 ? `${addDays(w.day, 1).replace(/-/g, "")}T000000` : `${d}T${hm(w.end)}`;
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//bludhaven//park//EN",
    // The zone the times are in, so every calendar reads them as New York's.
    "BEGIN:VTIMEZONE",
    "TZID:America/New_York",
    "BEGIN:DAYLIGHT",
    "TZOFFSETFROM:-0500",
    "TZOFFSETTO:-0400",
    "TZNAME:EDT",
    "DTSTART:19700308T020000",
    "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU",
    "END:DAYLIGHT",
    "BEGIN:STANDARD",
    "TZOFFSETFROM:-0400",
    "TZOFFSETTO:-0500",
    "TZNAME:EST",
    "DTSTART:19701101T020000",
    "RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU",
    "END:STANDARD",
    "END:VTIMEZONE",
    "BEGIN:VEVENT",
    `UID:${d}${hm(w.start)}-${encodeURIComponent(where)}@bludhaven`,
    `DTSTAMP:${stamp.toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    `DTSTART;TZID=America/New_York:${d}T${hm(w.start)}`,
    `DTEND;TZID=America/New_York:${end}`,
    `SUMMARY:Move the car: street cleaning (${where})`,
    ...(url ? [`URL:${url}`] : []),
    "BEGIN:VALARM",
    "TRIGGER:-PT60M",
    "ACTION:DISPLAY",
    "DESCRIPTION:Move the car for street cleaning",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}
