// Free help (the `help` set): places in the city that give something away or help for free, as
// points of one kind each, so the map's Help layer can show them together and filter them by kind.
// Each source (food programs, benefits offices, drop-in centers, libraries, LinkNYC, clinics...)
// is read by its own adapter in the pipeline and written as HelpRows. Restrooms keep their own set
// (@bludhaven/schema/restrooms); the Help layer reads both. Shared by the pipeline (writer) and the
// web app (reader), so it imports nothing at runtime beyond the hour types.
//
// Published file: manifest `files.set` is one HelpSet.
import type { Interval, Week, WallTime } from "./restrooms";

/** The kinds of help, in the order the filter lists them. Restrooms come from their own set. */
export const HELP_KINDS = ["food", "health", "shelter", "benefits", "wifi", "pets", "legal", "restrooms"] as const;
export type HelpKind = (typeof HELP_KINDS)[number];

/** Labels for the filter chips: terse, as the UI shows them. */
export const HELP_LABEL: Record<HelpKind, string> = {
  food: "Food",
  health: "Health",
  shelter: "Shelter",
  benefits: "Benefits",
  wifi: "Wi-Fi",
  pets: "Pets",
  legal: "Legal",
  restrooms: "Restrooms",
};

/**
 * Which weeks of the month a weekday's hours apply to, as a bitmask: bit 0 the 1st such weekday of
 * the month, ... bit 4 the 5th, bit 5 the last. Absent (or 0) means every week. "1st and 3rd
 * Saturday" is 0b101 on Saturday; "not on the 5th Wednesday" is 0b01111 on Wednesday.
 */
export type WeekMask = number;
export const EVERY_WEEK = 0;
export const LAST_WEEK = 1 << 5;

/**
 * One schedule at a place: what it is for (a sub-kind's label, e.g. "Pantry" or "Soup kitchen";
 * null when the place has one service), its weekly hours (null when they can't be read), and the
 * week-of-month rule per weekday, Sunday first (null: every week on every day).
 */
export interface HelpSchedule {
  what: string | null;
  week: Week | null;
  nth: WeekMask[] | null;
}

/** Bit flags on a row. */
export const HELP_FLAG = {
  /** Open around the clock (a LinkNYC kiosk, a 24-hour drop-in center). */
  always: 1,
  /** Walk in, no appointment needed. */
  walkIn: 2,
  /** Opens only when the city activates it (cooling centers in a heat emergency). */
  activated: 4,
  /** A small point: many of them, drawn small so they don't hide the rest (LinkNYC kiosks). */
  small: 8,
  /** Open around the clock from November through March (drop-in centers that stay open all night in winter). */
  winter24: 16,
  /** The hours carry a rule the schedules can't hold ("every other Thursday"): call ahead. */
  check: 32,
} as const;

/**
 * One place: [lon, lat, kind (HELP_KINDS index), sub (index into HelpSet.subs: "SNAP center",
 * "Library"...), name, address, phone, link, schedules (null when no hours are published),
 * posted hours text (kept when the schedules can't say everything), note, flags (HELP_FLAG),
 * source (index into HelpSet.srcs)].
 */
export type HelpRow = [
  lon: number,
  lat: number,
  kind: number,
  sub: number,
  name: string,
  address: string | null,
  phone: string | null,
  link: string | null,
  schedules: HelpSchedule[] | null,
  hours: string | null,
  note: string | null,
  flags: number,
  src: number,
];

/** Where the rows came from: the agency's list, its link, and the day that list was last updated. */
export interface HelpSource {
  id: string;
  /** The agency's short name: HRA, DHS, OTI... */
  agency: string;
  name: string;
  url: string;
  as_of: string;
}

export interface HelpSet {
  v: 1;
  subs: string[];
  srcs: HelpSource[];
  rows: HelpRow[];
}

/** New York wall-clock time with the date, which week-of-month rules need. */
export interface HelpTime extends WallTime {
  /** Day of the month, 1-31. */
  date: number;
  /** Days in this month. */
  dim: number;
}

/** Whether a weekday's rule covers the given date: the nth such weekday, or the last one. */
export function weekCovers(mask: WeekMask | undefined, date: number, dim: number): boolean {
  if (!mask) return true;
  const nth = Math.ceil(date / 7);
  if (mask & (1 << (nth - 1))) return true;
  return (mask & LAST_WEEK) !== 0 && date + 7 > dim;
}

/** The same wall time `days` later (or earlier), carrying the weekday, date and month over. */
export function addDays(t: HelpTime, days: number): HelpTime {
  let { date, month, dim } = t;
  date += days;
  while (date > dim) {
    date -= dim;
    month = (month % 12) + 1;
    dim = daysIn(month);
  }
  while (date < 1) {
    month = month === 1 ? 12 : month - 1;
    dim = daysIn(month);
    date += dim;
  }
  return { dow: (((t.dow + days) % 7) + 7) % 7, min: t.min, month, date, dim };
}

/** Days in a month; February is taken as 28, which only shifts "last week" rules on Feb 29. */
const daysIn = (month: number) => [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]!;

/** The intervals a schedule holds on the day `t` falls on, after its week-of-month rule. */
export function dayIntervals(s: HelpSchedule, t: HelpTime): Interval[] {
  if (!s.week) return [];
  if (!weekCovers(s.nth?.[t.dow], t.date, t.dim)) return [];
  return s.week[t.dow] ?? [];
}

export type HelpState =
  | { s: "open"; until: number; what: string | null }
  | { s: "closed"; opens: { days: number; dow: number; min: number; what: string | null } | null }
  | { s: "always" }
  | { s: "unknown" };

/**
 * Open now, from a row's schedules: open if any schedule is open (until that one's close), else
 * the soonest opening within two weeks across them (a 1st-Saturday pantry can be 5 weeks out; past
 * two weeks it reads as closed with no next opening, and the hours text says the rest).
 */
export function helpState(r: HelpRow, t: HelpTime): HelpState {
  if (r[11] & HELP_FLAG.always) return { s: "always" };
  if (r[11] & HELP_FLAG.winter24 && (t.month >= 11 || t.month <= 3)) return { s: "always" };
  const scheds = (r[8] ?? []).filter((s) => s.week);
  if (!scheds.length) return { s: "unknown" };
  let open: { until: number; what: string | null } | null = null;
  for (const s of scheds)
    for (const [o, c] of dayIntervals(s, t))
      if (t.min >= o && t.min < c && (!open || c > open.until)) open = { until: c, what: s.what };
  if (open) return { s: "open", ...open };
  let best: { days: number; dow: number; min: number; what: string | null } | null = null;
  for (let k = 0; k < 15 && !best; k++) {
    const day = addDays(t, k);
    for (const s of scheds)
      for (const [o] of dayIntervals(s, day))
        if ((k > 0 || o > t.min) && (!best || o < best.min)) best = { days: k, dow: day.dow, min: o, what: s.what };
  }
  return { s: "closed", opens: best };
}
