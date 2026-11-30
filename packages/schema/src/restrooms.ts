// Public restrooms (the `restrooms` set): every restroom on the city's Public Restrooms list
// (NYC Open Data i7jb-7jku: parks, libraries, plazas, privately owned public spaces, transit), with
// its hours read into a weekly schedule where the posted text allows it. Shared by the pipeline
// (writer) and the web app (reader), so it imports nothing at runtime.
//
// Published file: manifest `files.set` is one RestroomSet.

/** Where a restroom is, as the list files it. */
export const RESTROOM_KINDS = ["Park", "Library", "Plaza", "Public space", "Transit", "Other"] as const;

/** Accessibility, as the list grades it. */
export const RESTROOM_ACCESS = ["Fully accessible", "Partly accessible", "Not accessible", "Not listed"] as const;

/** Changing tables: everywhere, in some rooms only, none, or not listed. */
export const RESTROOM_CHANGING = ["Yes", "Some rooms", "No", "Not listed"] as const;

/** A day's opening hours: [open, close] in minutes after midnight; close may be 1440, or DUSK. */
export type Interval = [open: number, close: number];
/** Seven days, Sunday first; an empty day is closed. */
export type Week = Interval[][];
/** A closing time written as "dusk": sunset that month, from SUNSET_MIN. */
export const DUSK = -1;

/**
 * One restroom: [lon, lat, name, kind (RESTROOM_KINDS index), operator, listed closed (1: the list
 * says Not Operational, Closed or Closed for Construction), access (RESTROOM_ACCESS index), the
 * weekly hours or null when the text can't be read, the posted hours text, seasonal (1: open in
 * season only), hours run later in season (1), changing tables (RESTROOM_CHANGING index), note].
 */
export type RestroomRow = [
  lon: number,
  lat: number,
  name: string,
  kind: number,
  operator: string | null,
  closed: 0 | 1,
  access: number,
  week: Week | null,
  hours: string | null,
  seasonal: 0 | 1,
  later: 0 | 1,
  changing: number,
  note: string | null,
];

export interface RestroomSet {
  v: 1;
  /** The day the city last updated its list. */
  as_of: string;
  rows: RestroomRow[];
}

/** Sunset in New York around the middle of each month, wall clock, minutes after midnight (Jan first). */
export const SUNSET_MIN = [1015, 1050, 1140, 1175, 1205, 1230, 1225, 1195, 1145, 1095, 1005, 990] as const;

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const DAY_RE = "(sun|mon|tue|wed|thu|fri|sat)[a-z]*\\.?";
const TIME_RE = "(\\d{1,2})(?::(\\d{2}))?\\s*(a\\.?m\\.?|p\\.?m\\.?)?";
const RANGE = new RegExp(`^${TIME_RE}\\s*-\\s*(?:${TIME_RE}|(dusk))$`);
const DAY_SPAN = new RegExp(`^${DAY_RE}(?:\\s*(?:-|to|through)\\s*${DAY_RE})?`);

function minutes(h: string, m: string | undefined, mer: string | undefined): number | null {
  const hh = Number(h);
  const mm = m ? Number(m) : 0;
  if (hh > 24 || mm > 59) return null;
  if (!mer) return hh * 60 + mm;
  if (hh < 1 || hh > 12) return null;
  return ((hh % 12) + (mer[0] === "p" ? 12 : 0)) * 60 + mm;
}

/** "7am - 10pm", "10:00 am - 6:00 pm", "7am - dusk" as an interval; null when it isn't one. */
export function parseRange(text: string): Interval | null {
  const t = text
    .replace(/\bnoon\b/, "12pm")
    .replace(/\bmidnight\b/, "12am")
    .trim();
  const r = RANGE.exec(t);
  if (!r) return null;
  const [, h1, m1, a1, h2, m2, a2, dusk] = r;
  if (dusk) {
    const o = minutes(h1!, m1, a1 ?? "am");
    return o == null ? null : [o, DUSK];
  }
  // "8-4pm": the first time takes the second's half of the day unless that puts it after the close.
  let o = minutes(h1!, m1, a1 ?? a2);
  let c = minutes(h2!, m2, a2 ?? a1);
  if (o == null || c == null) return null;
  if (!a1 && a2 && o >= c) o = minutes(h1!, m1, "am");
  if (o == null) return null;
  if (c === 0) c = 1440;
  // A list typo, "Tuesday 10:00 pm - 7:00 pm", is the morning.
  if (o >= c && o >= 720 && o - 720 < c) o -= 720;
  // Past midnight ("6 AM – 1 AM") is open until midnight that day.
  if (o >= c && c < 360) c = 1440;
  return o < c ? [o, c] : null;
}

function daysOf(a: string, b: string | undefined): number[] {
  const i = DAYS.indexOf(a.slice(0, 3));
  const j = b ? DAYS.indexOf(b.slice(0, 3)) : i;
  if (i < 0 || j < 0) return [];
  const out: number[] = [];
  for (let d = i; ; d = (d + 1) % 7) {
    out.push(d);
    if (d === j) break;
  }
  return out;
}

/**
 * The posted hours as a week, or null when the text says something a schedule can't hold (months,
 * seasons, cleaning breaks, "by permit"). `later` is set when the text adds that hours run later in
 * season, which the schedule leaves out.
 */
export function parseHours(raw: string | null | undefined): { week: Week; later: boolean } | null {
  if (!raw) return null;
  let t = ` ${raw.toLowerCase()} `
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/\b(\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?)\s+to\s+(\d)/g, "$1 - $2");
  let later = false;
  if (/open later seasonally/.test(t)) {
    later = true;
    t = t.replace(/,?\s*open later seasonally/, " ");
  }
  if (/\b(24 ?hours|24\/7|open 24)\b/.test(t) && !/\d{1,2}\s*(am|pm|:)/.test(t))
    return { week: DAYS.map(() => [[0, 1440]]), later };
  // Months, seasons and breaks are more than a week can say.
  if (
    /(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|season|winter|summer|spring|fall|closure|break|permit|program|temp/.test(
      t,
    )
  )
    return null;
  // Line breaks and tabs from the libraries' tables split days as commas do.
  const parts = raw
    .toLowerCase()
    .replace(/[–—]/g, "-")
    .replace(/,?\s*open later seasonally/, "")
    .replace(/\b(\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?)\s+to\s+(\d)/g, "$1 - $2")
    .split(/\n|;|,| and /)
    .map((p) => p.replace(/\t/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const week: (Interval[] | undefined)[] = DAYS.map(() => undefined);
  let every: Interval | undefined;
  // "Monday to Friday, 9 am to 8 pm": days on their own carry to the hours after them.
  let pending: number[] | null = null;
  for (let p of parts) {
    p = p
      .replace(/^(open|hours:?)\s+/, "")
      .replace(/\b(daily|every ?day|7 days|all days)\b/, "")
      .replace(/\s*(&|and)\s*holidays?\b/, "")
      .replace(/(\s+et)?\.?$/, "")
      .trim();
    let days: number[] | null = null;
    if (/^weekdays?\b/.test(p)) {
      days = [1, 2, 3, 4, 5];
      p = p.replace(/^weekdays?/, "");
    } else if (/^weekends?\b/.test(p)) {
      days = [0, 6];
      p = p.replace(/^weekends?/, "");
    } else {
      const d = DAY_SPAN.exec(p);
      if (d) {
        days = daysOf(d[1]!, d[2]);
        p = p.slice(d[0].length);
      }
    }
    p = p
      .replace(/^[\s:,-]+/, "")
      .replace(/\s+(daily|every ?day)$/, "")
      .trim();
    if (!p) {
      // "Sun, Mon, Weds: 9:30am - 10pm": a list of days gathers until its hours.
      if (days) pending = [...(pending ?? []), ...days];
      continue;
    }
    if (pending) days = [...pending, ...(days ?? [])];
    pending = null;
    if (/^closed\.?$/.test(p)) {
      if (!days) return null;
      for (const d of days) week[d] = [];
      continue;
    }
    const r = parseRange(p);
    if (!r) return null;
    if (!days) {
      // Two ranges with no days ("7-12, 1-7") is a break, not a schedule.
      if (every) return null;
      every = r;
      continue;
    }
    for (const d of days) (week[d] ??= []).push(r);
  }
  const named = week.some((d) => d !== undefined);
  if (!named && !every) return null;
  // A range with no day covers the days not named; with days named and no such range, the rest are closed.
  return { week: week.map((d) => d ?? (every ? [[...every] as Interval] : [])), later };
}

/** New York wall-clock time: weekday (0 Sunday), minutes after midnight, month (1-12). */
export interface WallTime {
  dow: number;
  min: number;
  month: number;
}

export type OpenState =
  | { s: "open"; until: number; dusk: boolean }
  | { s: "closed"; opens: { dow: number; min: number } | null }
  | { s: "unknown"; why: "hours" | "season" | "later" | "listed" };

const closeOf = (i: Interval, month: number) => (i[1] === DUSK ? SUNSET_MIN[month - 1]! : i[1]);

/** Open now, by the posted hours; "unknown" when the list can't say (unread hours, seasonal, off season). */
export function openState(r: RestroomRow, at: WallTime): OpenState {
  const [, , , , , closed, , week, , seasonal, later] = r;
  if (closed) return { s: "unknown", why: "listed" };
  if (!week) return { s: "unknown", why: "hours" };
  // A seasonal restroom between November and March may be shut for the winter.
  if (seasonal && (at.month >= 11 || at.month <= 3)) return { s: "unknown", why: "season" };
  for (const i of week[at.dow] ?? []) {
    const c = closeOf(i, at.month);
    if (at.min >= i[0] && at.min < c) return { s: "open", until: c, dusk: i[1] === DUSK };
  }
  // Parks post short winter hours and run later from spring; after the posted close it may still be open.
  if (later && at.month >= 4 && at.month <= 10 && (week[at.dow] ?? []).some((i) => at.min >= closeOf(i, at.month)))
    return { s: "unknown", why: "later" };
  for (let k = 0; k < 8; k++) {
    const dow = (at.dow + k) % 7;
    const next = (week[dow] ?? []).filter((i) => k > 0 || i[0] > at.min).sort((a, b) => a[0] - b[0])[0];
    if (next) return { s: "closed", opens: { dow, min: next[0] } };
  }
  return { s: "closed", opens: null };
}

/** Metres between two points, near enough at the city's scale. */
export function metresBetween(a: readonly [number, number], b: readonly [number, number]): number {
  const dx = (a[0] - b[0]) * 84_421;
  const dy = (a[1] - b[1]) * 111_035;
  return Math.hypot(dx, dy);
}

/** The nearest restrooms the list calls open (not listed closed), nearest first, within `within` metres. */
export function nearestRestrooms(
  rows: readonly RestroomRow[],
  at: readonly [number, number],
  n = 1,
  within = 2000,
): { i: number; m: number }[] {
  const out: { i: number; m: number }[] = [];
  rows.forEach((r, i) => {
    if (r[5]) return;
    const m = metresBetween([r[0], r[1]], at);
    if (m <= within) out.push({ i, m });
  });
  return out.sort((a, b) => a.m - b.m).slice(0, n);
}
