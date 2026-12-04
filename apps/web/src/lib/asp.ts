// Alternate side parking: is a car OK on this curb, and until when. Pure: the rules come from the
// asp set (@bludhaven/schema/asp), the holidays from DOT's published suspension calendar below, and
// every time is New York wall-clock time whatever the visitor's own clock says.
import type { AspRule, AspSide } from "@bludhaven/schema/asp";
import { m } from "../paraglide/messages.js";
import { intlLocale } from "./i18n";

/**
 * DOT's alternate side parking suspension calendar (nyc.gov/html/dot/html/motorist/alternate-side-parking.shtml),
 * 2026 and 2027 as published. `true` marks a major legal holiday, when meters are suspended too; on
 * the others only street cleaning is off. Emergency suspensions (snow, storms) aren't on it.
 */
export const ASP_HOLIDAYS: Record<string, [string, boolean]> = {
  "2026-01-01": ["New Year's Day", true],
  "2026-01-06": ["Three Kings' Day", false],
  "2026-01-19": ["Martin Luther King Jr.'s Birthday", false],
  "2026-02-12": ["Lincoln's Birthday", false],
  "2026-02-16": ["Presidents' Day and Lunar New Year's Eve", false],
  "2026-02-17": ["Lunar New Year", false],
  "2026-02-18": ["Ash Wednesday and Losar", false],
  "2026-03-03": ["Purim", false],
  "2026-03-20": ["Eid al-Fitr", false],
  "2026-03-21": ["Eid al-Fitr", false],
  "2026-04-02": ["Holy Thursday and Passover", false],
  "2026-04-03": ["Good Friday and Passover", false],
  "2026-04-08": ["Passover (7th day)", false],
  "2026-04-09": ["Passover (8th day) and Orthodox Holy Thursday", false],
  "2026-04-10": ["Orthodox Good Friday", false],
  "2026-05-14": ["Solemnity of the Ascension", false],
  "2026-05-22": ["Shavuot", false],
  "2026-05-23": ["Shavuot", false],
  "2026-05-25": ["Memorial Day", true],
  "2026-05-27": ["Eid al-Adha", false],
  "2026-05-28": ["Eid al-Adha", false],
  "2026-06-19": ["Juneteenth", false],
  "2026-07-03": ["Independence Day", true],
  "2026-07-04": ["Independence Day", true],
  "2026-07-23": ["Tisha B'Av", false],
  "2026-08-15": ["Feast of the Assumption", false],
  "2026-09-07": ["Labor Day", true],
  "2026-09-12": ["Rosh Hashanah", false],
  "2026-09-13": ["Rosh Hashanah", false],
  "2026-09-21": ["Yom Kippur", false],
  "2026-09-26": ["Sukkot", false],
  "2026-09-27": ["Sukkot", false],
  "2026-10-03": ["Shemini Atzeret", false],
  "2026-10-04": ["Simchat Torah", false],
  "2026-10-12": ["Columbus Day", false],
  "2026-11-01": ["All Saints' Day", false],
  "2026-11-03": ["Election Day", false],
  "2026-11-08": ["Diwali", false],
  "2026-11-11": ["Veterans Day", false],
  "2026-11-26": ["Thanksgiving", true],
  "2026-12-08": ["Immaculate Conception", false],
  "2026-12-25": ["Christmas Day", true],
  "2027-01-01": ["New Year's Day", true],
  "2027-01-06": ["Three Kings' Day", false],
  "2027-01-18": ["Martin Luther King Jr.'s Birthday", false],
  "2027-02-05": ["Lunar New Year's Eve", false],
  "2027-02-06": ["Lunar New Year", false],
  "2027-02-07": ["Losar", false],
  "2027-02-10": ["Ash Wednesday", false],
  "2027-02-12": ["Lincoln's Birthday", false],
  "2027-02-15": ["Presidents' Day", false],
  "2027-03-09": ["Eid al-Fitr", false],
  "2027-03-10": ["Eid al-Fitr", false],
  "2027-03-23": ["Purim", false],
  "2027-03-25": ["Holy Thursday", false],
  "2027-03-26": ["Good Friday", false],
  "2027-03-28": ["Easter", false],
  "2027-04-22": ["Passover", false],
  "2027-04-23": ["Passover", false],
  "2027-04-28": ["Passover (7th day)", false],
  "2027-04-29": ["Passover (8th day) and Orthodox Holy Thursday", false],
  "2027-04-30": ["Orthodox Good Friday", false],
  "2027-05-06": ["Solemnity of the Ascension", false],
  "2027-05-16": ["Eid al-Adha", false],
  "2027-05-17": ["Eid al-Adha", false],
  "2027-05-31": ["Memorial Day", true],
  "2027-06-11": ["Shavuot", false],
  "2027-06-12": ["Shavuot", false],
  "2027-06-18": ["Juneteenth (observed)", false],
  "2027-06-19": ["Juneteenth", false],
  "2027-07-04": ["Independence Day", true],
  "2027-07-05": ["Independence Day (observed)", true],
  "2027-08-12": ["Tisha B'Av", false],
  "2027-08-15": ["Feast of the Assumption", false],
  "2027-09-06": ["Labor Day", true],
  "2027-10-02": ["Rosh Hashanah", false],
  "2027-10-03": ["Rosh Hashanah", false],
  "2027-10-11": ["Columbus Day and Yom Kippur", false],
  "2027-10-16": ["Sukkot", false],
  "2027-10-17": ["Sukkot", false],
  "2027-10-23": ["Shemini Atzeret", false],
  "2027-10-24": ["Simchat Torah", false],
  "2027-10-28": ["Diwali", false],
  "2027-11-01": ["All Saints' Day", false],
  "2027-11-02": ["Election Day", false],
  "2027-11-11": ["Veterans Day", false],
  "2027-11-25": ["Thanksgiving", true],
  "2027-12-08": ["Immaculate Conception", false],
  "2027-12-24": ["Christmas Day (observed)", true],
  "2027-12-25": ["Christmas Day", true],
  "2027-12-31": ["New Year's Day (observed)", true],
};
/** The calendar's holiday names as messages, so a page in another language names them in it. */
const HOLIDAY_WORDS: Record<string, () => string> = {
  "New Year's Day": m.side_asp_hol_new_year,
  "Three Kings' Day": m.side_asp_hol_three_kings,
  "Martin Luther King Jr.'s Birthday": m.side_asp_hol_mlk,
  "Lincoln's Birthday": m.side_asp_hol_lincoln,
  "Presidents' Day and Lunar New Year's Eve": m.side_asp_hol_presidents_lunar_eve,
  "Lunar New Year": m.side_asp_hol_lunar_new_year,
  "Ash Wednesday and Losar": m.side_asp_hol_ash_losar,
  "Purim": m.side_asp_hol_purim,
  "Eid al-Fitr": m.side_asp_hol_eid_fitr,
  "Holy Thursday and Passover": m.side_asp_hol_holy_thu_passover,
  "Good Friday and Passover": m.side_asp_hol_good_fri_passover,
  "Passover (7th day)": m.side_asp_hol_passover_7,
  "Passover (8th day) and Orthodox Holy Thursday": m.side_asp_hol_passover_8_orth_thu,
  "Orthodox Good Friday": m.side_asp_hol_orth_good_fri,
  "Solemnity of the Ascension": m.side_asp_hol_ascension,
  "Shavuot": m.side_asp_hol_shavuot,
  "Memorial Day": m.side_asp_hol_memorial,
  "Eid al-Adha": m.side_asp_hol_eid_adha,
  "Juneteenth": m.side_asp_hol_juneteenth,
  "Independence Day": m.side_asp_hol_independence,
  "Tisha B'Av": m.side_asp_hol_tisha_bav,
  "Feast of the Assumption": m.side_asp_hol_assumption,
  "Labor Day": m.side_asp_hol_labor,
  "Rosh Hashanah": m.side_asp_hol_rosh_hashanah,
  "Yom Kippur": m.side_asp_hol_yom_kippur,
  "Sukkot": m.side_asp_hol_sukkot,
  "Shemini Atzeret": m.side_asp_hol_shemini_atzeret,
  "Simchat Torah": m.side_asp_hol_simchat_torah,
  "Columbus Day": m.side_asp_hol_columbus,
  "All Saints' Day": m.side_asp_hol_all_saints,
  "Election Day": m.side_asp_hol_election,
  "Diwali": m.side_asp_hol_diwali,
  "Veterans Day": m.side_asp_hol_veterans,
  "Thanksgiving": m.side_asp_hol_thanksgiving,
  "Immaculate Conception": m.side_asp_hol_immaculate,
  "Christmas Day": m.side_asp_hol_christmas,
  "Lunar New Year's Eve": m.side_asp_hol_lunar_eve,
  "Losar": m.side_asp_hol_losar,
  "Ash Wednesday": m.side_asp_hol_ash,
  "Presidents' Day": m.side_asp_hol_presidents,
  "Holy Thursday": m.side_asp_hol_holy_thu,
  "Good Friday": m.side_asp_hol_good_fri,
  "Easter": m.side_asp_hol_easter,
  "Passover": m.side_asp_hol_passover,
  "Juneteenth (observed)": m.side_asp_hol_juneteenth_obs,
  "Independence Day (observed)": m.side_asp_hol_independence_obs,
  "Columbus Day and Yom Kippur": m.side_asp_hol_columbus_yom_kippur,
  "Christmas Day (observed)": m.side_asp_hol_christmas_obs,
  "New Year's Day (observed)": m.side_asp_hol_new_year_obs,
};

/** DOT's alternate side parking page: the calendar, and snow and emergency suspensions. */
export const ASP_DOT_URL = "https://www.nyc.gov/html/dot/html/motorist/alternate-side-parking.shtml";

/** The last day the calendar above covers; past it a holiday can't be told, so the page says so. */
export const ASP_CALENDAR_END = "2027-12-31";

/** A New York wall-clock moment: the day (YYYY-MM-DD), its weekday (0 = Sunday) and minutes after midnight. */
export interface NyTime {
  day: string;
  dow: number;
  min: number;
}

const NY_PARTS = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** The New York wall clock at an instant. */
export function nyTime(at: Date): NyTime {
  const p = Object.fromEntries(NY_PARTS.formatToParts(at).map((x) => [x.type, x.value]));
  const day = `${p.year}-${p.month}-${p.day}`;
  return { day, dow: dowOf(day), min: Number(p.hour) * 60 + Number(p.minute) };
}

const dowOf = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();
/** The day `n` days after `day`. */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Why street cleaning is off on a day, or undefined when it's on (or the day is past the calendar). */
export function suspendedOn(day: string, extra: Record<string, string> = {}): string | undefined {
  if (extra[day]) return extra[day];
  const name = ASP_HOLIDAYS[day]?.[0];
  // The calendar's English name picks the page language's name; one it doesn't list stays as written.
  return name && m.tpl_holiday({ h: name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""), name });
}

/** A day street cleaning is off citywide, from DOT's calendar: its name and whether meters are off too. */
export interface DayOff {
  day: string;
  name: string;
  meters: boolean;
}

/** The days off from `day` on (it included), within `within` days. */
export function daysOff(day: string, within = 62): DayOff[] {
  const out: DayOff[] = [];
  for (let i = 0; i < within; i++) {
    const d = addDays(day, i);
    const h = ASP_HOLIDAYS[d];
    if (h) out.push({ day: d, name: suspendedOn(d)!, meters: h[1] });
  }
  return out;
}

/** One cleaning window on one day. */
export interface AspWindow {
  day: string;
  dow: number;
  start: number;
  end: number;
  /** Why it's off that day, when it is. */
  off?: string;
}

/** The windows on one day, earliest first, merged where the curb's rules overlap. */
export function windowsOn(rules: readonly AspRule[], day: string, extra: Record<string, string> = {}): AspWindow[] {
  const dow = dowOf(day);
  const off = suspendedOn(day, extra);
  const spans = rules
    .filter(([days]) => days & (1 << dow))
    .map(([, s, e]) => [s, e] as [number, number])
    .sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const [s, e] of spans) {
    const last = merged.at(-1);
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  }
  return merged.map(([start, end]) => ({ day, dow, start, end, ...(off ? { off } : {}) }));
}

export type AspVerdict =
  /** Cleaning is on now: the car has to move, the window ends at `until`. */
  | { kind: "move"; until: AspWindow; next?: AspWindow }
  /** No cleaning now; the next one that counts starts `next` (none within two weeks when missing). */
  | { kind: "ok"; next?: AspWindow };

/** How far ahead the verdict looks for the next cleaning, days. */
const LOOK_DAYS = 14;

/** Is a car OK on a curb with these rules at this moment, and until when. */
export function aspVerdict(rules: readonly AspRule[], now: NyTime, extra: Record<string, string> = {}): AspVerdict {
  const upcoming: AspWindow[] = [];
  for (let i = 0; i <= LOOK_DAYS; i++) {
    for (const w of windowsOn(rules, addDays(now.day, i), extra)) {
      if (w.off) continue;
      if (i === 0 && w.end <= now.min) continue;
      upcoming.push(w);
    }
  }
  const first = upcoming[0];
  if (first && first.day === now.day && first.start <= now.min)
    return { kind: "move", until: first, next: upcoming[1] };
  return { kind: "ok", next: first };
}

/** A weekday's name in the page's language: 0 = Sunday. */
/** A weekday's name in the reader's language: 0 is Sunday. */
export const weekday = (dow: number, width: "long" | "short") =>
  new Intl.DateTimeFormat(intlLocale(), { weekday: width, timeZone: "UTC" }).format(new Date(Date.UTC(2023, 0, 1 + dow, 12)));

/** "8:30", "10": a time without its half of the day. */
const hm = (min: number) => {
  const h = Math.floor(min / 60) % 24;
  const mm = min % 60;
  return `${h % 12 || 12}${mm ? `:${String(mm).padStart(2, "0")}` : ""}`;
};
const isNoonOrMidnight = (min: number) => min === 720 || min === 0 || min === 1440;

/** "8:30 AM", "noon", "midnight". */
export function clock(min: number): string {
  if (min === 720) return m.tpl_time_noon();
  if (min === 0 || min === 1440) return m.tpl_time_midnight();
  return (Math.floor(min / 60) % 24 < 12 ? m.side_asp_am : m.side_asp_pm)({ t: hm(min) });
}

/** "8:30–10 AM", "11:30 AM–1 PM". */
export function span(start: number, end: number): string {
  const same = start < 720 === end <= 720 && !isNoonOrMidnight(start) && !isNoonOrMidnight(end);
  return same ? `${hm(start)}–${clock(end)}` : `${clock(start)}–${clock(end)}`;
}

/** "today", "tomorrow", "Thursday" (within a week) or "Thu Dec 10". */
export function dayWord(day: string, today: string): string {
  if (day === today) return m.side_asp_today();
  if (day === addDays(today, 1)) return m.side_asp_tomorrow();
  for (let i = 2; i < 7; i++) if (day === addDays(today, i)) return weekday(dowOf(day), "long");
  const d = new Date(`${day}T12:00:00Z`);
  return m.side_asp_date({
    weekday: weekday(d.getUTCDay(), "short"),
    month: d.toLocaleString(intlLocale(), { month: "short", timeZone: "UTC" }),
    day: String(d.getUTCDate()),
  });
}

/** A holiday's name from the calendar below, in the page's language. */
export function holidayName(name: string): string {
  return HOLIDAY_WORDS[name]?.() ?? name;
}

/** "Mon & Thu", "Mon–Sat", "Mon, Wed & Fri" (weeks read Monday first; a run of three or more is a range). */
export function daysText(days: number): string {
  const order = [1, 2, 3, 4, 5, 6, 0];
  const runs: number[][] = [];
  for (const d of order) {
    if (!(days & (1 << d))) continue;
    const last = runs.at(-1);
    if (last && order.indexOf(last.at(-1)!) === order.indexOf(d) - 1) last.push(d);
    else runs.push([d]);
  }
  const parts = runs.flatMap((r) =>
    r.length >= 3 ? [`${weekday(r[0]!, "short")}–${weekday(r.at(-1)!, "short")}`] : r.map((d) => weekday(d, "short")),
  );
  return parts.length > 1 ? m.side_asp_and({ a: parts.slice(0, -1).join(", "), b: parts.at(-1)! }) : parts.join("");
}

/** The rules in words: "Mon & Thu 8:30–10 AM". Same times on several days are said once. */
export function rulesText(rules: readonly AspRule[]): string {
  const byTime = new Map<string, number>();
  for (const [days, s, e] of rules) byTime.set(`${s}-${e}`, (byTime.get(`${s}-${e}`) ?? 0) | days);
  return [...byTime]
    .map(([k, days]) => {
      const [s, e] = k.split("-").map(Number) as [number, number];
      return `${daysText(days)} ${span(s, e)}`;
    })
    .join("; ");
}

/** "north side", or "side" when DOT left it blank. */
export const sideWord = (s: string) =>
  s === "N" ? m.side_asp_side_N() : s === "S" ? m.side_asp_side_S() : s === "E" ? m.side_asp_side_E() : s === "W" ? m.side_asp_side_W() : m.side_asp_side();

/** Metres per degree, at New York's latitude. */
const M_X = 84_421;
const M_Y = 111_035;

/** Metres from a point to a run of sign positions (a line through them, or the one point). */
export function metresTo(lon: number, lat: number, pts: readonly (readonly [number, number])[]): number {
  let best = Infinity;
  const px = lon * M_X;
  const py = lat * M_Y;
  for (let i = 0; i < pts.length; i++) {
    const ax = pts[i]![0] * M_X;
    const ay = pts[i]![1] * M_Y;
    const b = pts[i + 1] ?? pts[i]!;
    const bx = b[0] * M_X;
    const by = b[1] * M_Y;
    const dx = bx - ax;
    const dy = by - ay;
    const l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
    best = Math.min(best, Math.hypot(px - (ax + t * dx), py - (ay + t * dy)));
  }
  return best;
}

/** One stretch of a curb with one set of rules. */
export interface Stretch {
  order: string;
  rules: AspRule[];
  signs: [number, number][];
  /** Metres from the asked point. */
  m: number;
}
/** One side of a block: its stretches, nearest first. */
export interface Curb {
  side: string;
  stretches: Stretch[];
  m: number;
}
/** A block of one street between two cross streets, with its curbs that have cleaning signs. */
export interface Block {
  boro: number;
  on: string;
  from: string;
  to: string;
  curbs: Curb[];
  m: number;
}

const SHORT: Record<string, string> = {
  Street: "St",
  Avenue: "Ave",
  Road: "Rd",
  Place: "Pl",
  Boulevard: "Blvd",
  Parkway: "Pkwy",
  Drive: "Dr",
  East: "E",
  West: "W",
  North: "N",
  South: "S",
};
/** "WEST 186 STREET" → "W 186th St"; "5 AVENUE" → "5th Ave"; "SAINT NICHOLAS AVENUE" → "Saint Nicholas Ave". */
export function streetName(s: string): string {
  const words = s
    .toLowerCase()
    .replace(/\b([a-z])/g, (c) => c.toUpperCase())
    .replace(/\b(\d+)\b(?= (?:Street|Avenue|Road|Place|Drive|Lane|Court|Terrace))/g, (n) => ordinal(Number(n)))
    .split(" ");
  // "East" is short only before a name ("E 17th St"), never as the name ("East Drive" stays).
  return words.map((w, i) => (SHORT[w] && (i > 0 || words.length > 2) ? SHORT[w] : w)).join(" ");
}
const ordinal = (n: number) =>
  `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

/**
 * The blocks with cleaning signs within `r` metres of a point, nearest first. Both sides of a street
 * are one block whichever way DOT wrote its cross streets.
 */
export function blocksNear(sides: readonly AspSide[], lon: number, lat: number, r = 150, max = 4): Block[] {
  const blocks = new Map<string, Block>();
  for (const [order, boro, on, from, to, side, rules, signs] of sides) {
    const m = metresTo(lon, lat, signs);
    if (m > r) continue;
    const [a, b] = [from, to].sort();
    const k = `${boro}|${on}|${a}|${b}`;
    const blk = blocks.get(k) ?? { boro, on, from, to, curbs: [], m };
    blocks.set(k, blk);
    blk.m = Math.min(blk.m, m);
    let c = blk.curbs.find((x) => x.side === side);
    if (!c) blk.curbs.push((c = { side, stretches: [], m }));
    c.m = Math.min(c.m, m);
    c.stretches.push({ order, rules, signs, m });
  }
  const out = [...blocks.values()].sort((p, q) => p.m - q.m).slice(0, max);
  for (const b of out) {
    b.curbs.sort((p, q) => p.side.localeCompare(q.side));
    for (const c of b.curbs) c.stretches.sort((p, q) => p.m - q.m);
  }
  return out;
}

/** The sides of a street a block's curbs could be on: north and south, or east and west. */
export function bothSides(b: Block): string[] {
  const have = b.curbs.map((c) => c.side);
  if (have.some((s) => s === "N" || s === "S")) return ["N", "S"];
  if (have.some((s) => s === "E" || s === "W")) return ["E", "W"];
  return have;
}
