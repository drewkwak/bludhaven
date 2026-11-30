// Free food: the city's Food Help NYC list (HRA's Community Food Connection programs: food pantries
// and soup kitchens), as rows for the shared Help set. The list's public map layer carries each
// program's hours per day (up to three slots, pantry and kitchen apart), phone, address, a floor or
// entrance line and the program type (halal, kosher, mobile, clients with HIV). Notes such as
// "1st & 3rd Saturday only" or "not open on the 5th Wednesday" are read into week-of-month masks
// where every word of the note is understood; anything else keeps the weekly hours and is flagged
// unsure, with the note shown as written.
import { log } from "../log";
import { config } from "../config";
import { ok, patiently } from "../sources/socrata/meta";

/** Food Help NYC's public layer of open programs. */
export const FOOD_HELP_SOURCE = {
  name: "Food Help NYC (NYC HRA)",
  url: "https://finder.nyc.gov/foodhelp/",
} as const;

/** A day's opening hours: [open, close] in minutes after midnight. */
type Interval = [open: number, close: number];
/** Seven days, Sunday first; an empty day is closed. */
type Week = Interval[][];

/** Bit k-1: the k-th such weekday of the month (1-5); LAST_WEEK: the last one; 0: every week. */
export const LAST_WEEK = 32;

export interface FoodSchedule {
  what: "Pantry" | "Kitchen";
  week: Week;
  /** Per weekday (Sunday first), which weeks of the month; null when every week. */
  nth: number[] | null;
}

export interface FoodHelpRow {
  lon: number;
  lat: number;
  /** "Food pantry", "Soup kitchen" or "Pantry and kitchen". */
  sub: string;
  name: string;
  /** "2345 University Ave, Bronx". */
  address: string | null;
  phone: string | null;
  link: string | null;
  schedules: FoodSchedule[];
  /** The days and hours in words, when the schedules can't hold all of it (null otherwise). */
  hours: string | null;
  /** Floor or entrance, the list's own note, and who it serves (halal, kosher, mobile, HIV). */
  note: string | null;
  /** Halal, Kosher, Mobile, HIV clients. */
  tags: string[];
  /** 1 when a note qualifies the hours in a way the masks can't hold ("every other Thursday"). */
  unsure: 0 | 1;
}

/**
 * One program as the build reads it, the shape a saved copy keeps too: [lon, lat, name, pantry
 * type (FP, FPH, FPK, FPM, FPHA or ""), kitchen type (SK, SKK, SKM or ""), phone, address, zip,
 * location line, pantry hours, kitchen hours, pantry note, kitchen note]. Hours are "tue0900-1100
 * sat1330-1630", 24-hour, Monday first as the list stores them.
 */
export type FoodRaw = [
  lon: number,
  lat: number,
  name: string,
  fp: string,
  sk: string,
  phone: string,
  address: string,
  zip: number | string,
  where: string,
  fpHours: string,
  skHours: string,
  fpNote: string,
  skNote: string,
];

const DAY3 = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const DAY_NAME = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** 780 as "1 PM", 570 as "9:30 AM". */
const clockText = (m: number) => {
  const h = Math.floor(m / 60) % 24;
  const mm = m % 60;
  return `${h % 12 || 12}${mm ? `:${String(mm).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
};
const LIST_DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

/** A layer value as text: strings and numbers as written, anything else empty. */
const textOf = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");

/** "09:00 AM" or "9:00 AM" as "0900". */
function hhmm(v: unknown): string | null {
  const m = /^(\d{1,2}):(\d{2})\s*([AP])/i.exec(textOf(v));
  if (!m) return null;
  const h = (Number(m[1]) % 12) + (m[3]!.toUpperCase() === "P" ? 12 : 0);
  return `${String(h).padStart(2, "0")}${m[2]}`;
}

/** The layer's attributes as a FoodRaw. */
export function rawOf(a: Record<string, unknown>): FoodRaw {
  const hours = (p: "fp" | "sk") =>
    LIST_DAYS.flatMap((d) =>
      [1, 2, 3].flatMap((i) => {
        const o = hhmm(a[`${p}_${d}_open${i}`]);
        const c = hhmm(a[`${p}_${d}_close${i}`]);
        return o && c ? [`${d}${o}-${c}`] : [];
      }),
    ).join(" ");
  const s = textOf;
  return [
    Math.round(Number(a.lon) * 1e6) / 1e6,
    Math.round(Number(a.lat) * 1e6) / 1e6,
    s(a.program),
    s(a.type_fp),
    s(a.type_sk),
    s(a.org_phone),
    s(a.distadd).replace(/,\s*(New York|NY)\s*,\s*\d{5}(,\s*USA)?\s*$/i, ""),
    s(a.distzip),
    s(a.dist_location_info),
    hours("fp"),
    hours("sk"),
    s(a.fp_notes),
    s(a.sk_notes),
  ];
}

/** "tue0900-1100 sat1330-1630" as a week, Sunday first. Closing before opening is read as a PM
 * slip ("9:00 AM - 5:00 AM"); an opening before 5 AM ahead of a later close is the same slip
 * ("2:00 AM - 4:00 PM"). A slot that closes when it opens has no closing time: it is left out of
 * the week and returned in `starts` ([weekday, minute]) so the row can say when it starts. */
export function weekOf(text: string): { week: Week; starts: [number, number][] } {
  const week: Week = DAY3.map(() => []);
  const starts: [number, number][] = [];
  for (const t of text.split(/\s+/).filter(Boolean)) {
    const m = /^([a-z]{3})(\d{2})(\d{2})-(\d{2})(\d{2})$/.exec(t);
    const d = m ? DAY3.indexOf(m[1]!) : -1;
    if (!m || d < 0) continue;
    let o = Number(m[2]) * 60 + Number(m[3]);
    let c = Number(m[4]) * 60 + Number(m[5]);
    if (c === 0) c = 1440;
    if (c < o && c + 720 > o) c += 720;
    if (o < 300 && o + 720 < c) o += 720;
    if (c <= o) {
      starts.push([d, o]);
      continue;
    }
    week[d]!.push([o, c]);
  }
  for (const d of week) d.sort((x, y) => x[0] - y[0]);
  return { week, starts };
}

const DAY_WORD: Record<string, number> = {
  sun: 0,
  sunday: 0,
  sundays: 0,
  mon: 1,
  monday: 1,
  mondays: 1,
  "monday's": 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  tuesdays: 2,
  wed: 3,
  weds: 3,
  wednesday: 3,
  wednesdays: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  thursdays: 4,
  fri: 5,
  friday: 5,
  fridays: 5,
  sat: 6,
  saturday: 6,
  saturdays: 6,
};
const ORD_WORD: Record<string, number> = {
  "1st": 1,
  first: 1,
  "2nd": 2,
  second: 2,
  "3rd": 3,
  third: 3,
  "4th": 4,
  fourth: 4,
  "5th": 5,
  fifth: 5,
  "1": 1,
  "2": 2,
  "3": 3,
  "4": 4,
  "5": 5,
  "2rd": 2,
};
/** Words a schedule note uses around its days and weeks that change nothing. */
const FILLER = new Set(
  "only open opens operate operates distributes distribution are on the of in a for month monthly each every once and & food pantry soup kitchen".split(
    " ",
  ),
);
/** Notes that qualify who or when beyond weeks of the month: kept as written, flagged. */
const UNSURE = /\b(every other|other week|biweekly|appt|appointment|seniors?|members?|registered|referral)\b/;

/**
 * A note's weeks of the month, per weekday, for the days the week opens. `nth` is null when the note
 * says nothing about weeks; `unsure` when it says something the masks can't hold.
 */
export function readNote(note: string, week: Week): { nth: number[] | null; unsure: boolean } {
  const t = ` ${note.toLowerCase()} `
    .replace(/\d{1,2}(:\d{2})?\s*(am|pm)?\s*-\s*\d{1,2}(:\d{2})?\s*(am|pm)/g, " ") // a time repeated from the hours
    .replace(/[(),.:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!t) return { nth: null, unsure: false };
  // "2 last Saturdays" is two weeks counted from the end, which the masks don't count.
  if (UNSURE.test(t) || /\b\d\s+last\b/.test(t)) return { nth: null, unsure: true };
  const open = week.map((d) => d.length > 0);
  const tokens = t.split(" ").filter((w) => !FILLER.has(w));
  // A note that only names the days the hours already give ("Food Pantry SAT") says nothing new.
  const masks: (number | null)[] = DAY3.map(() => null);
  let pending: number[] = []; // weeks named, waiting for their day
  let last: number[] | null = null; // the day just named, for "Saturday 2nd & 4th"
  let not = false;
  let sawWeek = false;
  const put = (days: number[], weeks: number[]) => {
    let m = 0;
    for (const w of weeks) m |= w === 6 ? LAST_WEEK : 1 << (w - 1);
    for (const d of days) masks[d] = (masks[d] ?? 0) | m;
  };
  for (let i = 0; i < tokens.length; i++) {
    const w = tokens[i]!;
    if (w === "not" || w === "no" || w === "closed" || w === "except") {
      not = true;
      continue;
    }
    if (w === "last") {
      pending.push(6);
      sawWeek = true;
      continue;
    }
    if (w in ORD_WORD) {
      pending.push(ORD_WORD[w]!);
      sawWeek = true;
      continue;
    }
    if (w === "or" || w === "week" || w === "weeks") continue;
    if (w in DAY_WORD) {
      const d = DAY_WORD[w]!;
      if (!open[d]) return { nth: null, unsure: true };
      if (pending.length) {
        if (not) {
          // "not open on the 5th Wednesday": every week but those.
          let m = 31;
          for (const p of pending) if (p <= 5) m &= ~(1 << (p - 1));
          masks[d] = m;
        } else put([d], pending);
        last = [d];
        // "5th Wed or Thur": the weeks carry to the next day named.
        if (tokens[i + 1] !== "or") pending = [];
      } else {
        last = [d];
        if (masks[d] == null) masks[d] = 0;
      }
      continue;
    }
    return { nth: null, unsure: true }; // a word this reader doesn't know
  }
  if (pending.length) {
    // Weeks after their day ("Saturday 2nd & 4th"), or with no day at all ("on the 1st & 3rd"): the open days.
    const days = last ?? open.flatMap((o, d) => (o ? [d] : []));
    if (not)
      for (const d of days) {
        let m = 31;
        for (const p of pending) if (p <= 5) m &= ~(1 << (p - 1));
        masks[d] = m;
      }
    else put(days, pending);
  }
  if (!sawWeek) return { nth: null, unsure: false };
  // "1st, 2nd, 3rd & 4th": every week but a 5th; all five is every week.
  const nth = masks.map((m) => (m == null || (m & 31) === 31 ? 0 : m));
  return { nth: nth.some((m) => m) ? nth : null, unsure: false };
}

const SMALL = new Set("of the and in for to at on a an by with de del para".split(" "));
/** Short words without a vowel that are abbreviations, not acronyms. */
const ABBREV = new Set("st mt dr rd ln pl blvd pkwy hwy fl ft svcs svc jr sr bklyn ctr hgts".split(" "));
const ACRONYMS = new Set(
  "aids hiv icna ymca camba payo copo opin faic acqc amphs nyu nia nyc usa sda ame mas vfw crw uc lt rc fp sk us ny cfc cdc".split(
    " ",
  ),
);

/** An all-capitals name or street in title case, acronyms kept. In mixed case, only words in
 * capitals of four letters or more change ("167 EAST 43rd St"). */
export function titled(s: string): string {
  const t = s.replace(/\s+/g, " ").trim();
  const mixed = /[a-z]/.test(t);
  return t
    .split(" ")
    .map((orig, i) => {
      if (mixed && !/^[A-Z]{4,}$/.test(orig)) return orig;
      const w = orig.toLowerCase();
      return w.replace(/[a-z0-9.'&-]+/g, (word) => {
        const bare = word.replace(/[^a-z0-9]/g, "");
        if (/^\d+(st|nd|rd|th)$/.test(bare)) return word; // 161st, 3rd
        if (/\d/.test(bare)) return word.toUpperCase(); // UA3
        if (/^([a-z]\.){2,}[a-z]?\.?$/.test(word)) return word.toUpperCase(); // H.A.N.D.S., R.C.
        if (ACRONYMS.has(bare) || (bare.length > 1 && !ABBREV.has(bare) && !/[aeiouy]/.test(bare)))
          return word.toUpperCase(); // CCCS
        if (bare.length === 1 && i > 0 && !SMALL.has(bare)) return word.toUpperCase(); // C and MA
        if (i > 0 && SMALL.has(bare)) return word;
        return word
          .split(/([-'])/)
          .map((p) =>
            p.length > 1 || (p.length === 1 && /[a-z]/.test(p) && p !== "s") ? p[0]!.toUpperCase() + p.slice(1) : p,
          )
          .join("");
      });
    })
    .join(" ");
}

/** The list's name, without its own program codes ("(FP)", "(83344)", "(BK)") or doubled spaces. */
export function nameOf(raw: string): string {
  const n = raw
    .replace(/\(\s*(fp|sk|fph|fpk|fpm|fpha|skk|skm|fp\s*&\s*sk|bk|bx|qn|si|bklyn|\d{4,})\s*\)/gi, " ")
    .replace(/\s+-?\s*f\.?p\.?\s*$/i, "")
    .replace(/\s+/g, " ")
    .replace(/[\s-]+$/, "")
    .trim();
  return titled(n);
}

function boroughOfZip(zip: string): string | null {
  const z = Number(zip.slice(0, 3));
  if (z >= 100 && z <= 102) return "Manhattan";
  if (z === 103) return "Staten Island";
  if (z === 104) return "Bronx";
  if (z === 112) return "Brooklyn";
  if (z === 110 || z === 111 || z === 113 || z === 114 || z === 116) return "Queens";
  return null;
}

/** "2345 University Ave, Bronx": the street, then the place the list names, or the borough by ZIP. */
export function addressOf(raw: string, zip: string): string | null {
  const parts = raw
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  const street = parts[0] ? titled(parts[0].replace(/\s+\d{5}$/, "")) : "";
  if (!street) return null;
  const place = parts[1];
  // The list's second part is a place in mixed case ("Jackson Heights"); all capitals or a floor ("2ND FL") isn't.
  const named = place && /[a-z]/.test(place) && !/^(new york|ny)$/i.test(place) && !/\d/.test(place) ? place : null;
  const area = named ?? boroughOfZip(zip);
  return area ? `${street}, ${area}` : street;
}

/** "(212) 222-3882,107" as "(212) 222-3882 ext. 107"; anything short of ten digits is dropped. */
export function phoneOf(raw: string): string | null {
  const m = /^\s*(\(\d{3}\)\s*\d{3}-\d{4})\s*(?:,\s*(\d+))?/.exec(raw);
  if (!m) return null;
  return m[2] ? `${m[1]} ext. ${m[2]}` : m[1]!;
}

const TAG_OF: Record<string, string> = {
  FPH: "Halal",
  FPK: "Kosher",
  SKK: "Kosher",
  FPM: "Mobile",
  SKM: "Mobile",
  FPHA: "HIV clients",
};

/** One program as a row for the Help set, or null without a place in the city or any hours. */
export function foodRow(r: FoodRaw): FoodHelpRow | null {
  const [lon, lat, rawName, fp, sk, phone, address, zip, where, fpHours, skHours, fpNote, skNote] = r;
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || lon > -73.6 || lon < -74.3 || lat < 40.45 || lat > 40.95)
    return null;
  const name = nameOf(rawName);
  if (!name) return null;
  const schedules: FoodSchedule[] = [];
  const notes: string[] = [];
  const hours: string[] = [];
  let unsure = false;
  for (const [what, type, times, rawNote] of [
    ["Pantry", fp, fpHours, fpNote],
    ["Kitchen", sk, skHours, skNote],
  ] as const) {
    if (!type) continue;
    const { week, starts } = weekOf(times);
    for (const [d, m] of starts) hours.push(`${what} ${DAY_NAME[d]} from ${clockText(m)}, closing time not listed`);
    if (starts.length) unsure = true;
    const note = noteText(rawNote);
    if (!week.some((d) => d.length)) {
      if (starts.length && note) notes.push(note);
      continue;
    }
    const read = note ? readNote(note, week) : { nth: null, unsure: false };
    schedules.push({ what, week, nth: read.nth });
    if (read.unsure) unsure = true;
    if (note && (read.unsure || !read.nth)) notes.push(note);
  }
  // A program with no hours on the list at all says nothing about when to go.
  if (!schedules.length && !hours.length) return null;
  const kinds = new Set([...schedules.map((s) => s.what), ...(hours.length ? [fp ? "Pantry" : "Kitchen"] : [])]);
  const sub = kinds.size === 2 ? "Pantry and kitchen" : kinds.has("Kitchen") ? "Soup kitchen" : "Food pantry";
  const tags = [...new Set([TAG_OF[fp], TAG_OF[sk]].filter((t): t is string => !!t))];
  const whereText =
    where && !/^(at|near)\b/i.test(where) && where.toUpperCase() === where && boroughish(where) ? null : where;
  const note = [whereText ? titledLine(whereText) : null, ...notes].filter(Boolean).join(" · ") || null;
  return {
    lon,
    lat,
    sub,
    name,
    address: addressOf(address, String(zip)),
    phone: phoneOf(phone),
    link: null,
    schedules,
    hours: hours.length ? hours.join("; ") : null,
    note,
    tags,
    unsure: unsure ? 1 : 0,
  };
}

/** A note as written, or in sentence case when written in capitals ("EVERY OTHER THURSDAY ONLY"
 * as "Every other Thursday only"), day names capitalized. */
export function noteText(raw: string): string {
  const t = raw.replace(/\s+/g, " ").trim();
  if (!t || /[a-z]/.test(t)) return t;
  const lower = t
    .toLowerCase()
    .replace(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z']*/g, (w) =>
      w.startsWith("month") ? w : w[0]!.toUpperCase() + w.slice(1),
    );
  return lower[0]!.toUpperCase() + lower.slice(1);
}

/** The list enters some sites twice, a pantry and a kitchen at one door ("Church of God Prophecy
 * (FP)" and "(SK)"): rows at the same point whose names match, or one begins the other, are one
 * place with both schedules. */
export function mergeSites(rows: FoodHelpRow[]): FoodHelpRow[] {
  const out: FoodHelpRow[] = [];
  const key = (n: string) =>
    n
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .replace(/\b(inc|the)\b/g, "")
      .replace(/\s+/g, " ")
      .trim();
  for (const r of rows) {
    const same = out.find(
      (o) =>
        o.lon === r.lon &&
        o.lat === r.lat &&
        (key(o.name).startsWith(key(r.name)) || key(r.name).startsWith(key(o.name))),
    );
    if (!same) {
      out.push({ ...r, schedules: [...r.schedules], tags: [...r.tags] });
      continue;
    }
    same.schedules.push(...r.schedules.filter((s) => !same.schedules.some((t) => t.what === s.what)));
    const kinds = new Set(same.schedules.map((s) => s.what));
    same.sub = kinds.size === 2 ? "Pantry and kitchen" : same.sub;
    if (key(r.name).length < key(same.name).length) same.name = r.name;
    same.tags = [...new Set([...same.tags, ...r.tags])];
    same.phone ??= r.phone;
    same.note = [...new Set([same.note, r.note].filter(Boolean))].join(" · ") || null;
    same.hours = [same.hours, r.hours].filter(Boolean).join("; ") || null;
    same.unsure = same.unsure || r.unsure ? 1 : 0;
  }
  return out;
}

/** The list fills the location line with the neighborhood ("CORONA", "LONG ISLAND CITY") at some
 * sites; the address already says where, so that line is dropped. Floors and entrances stay. */
function boroughish(where: string): boolean {
  return !/\d|floor|fl\b|suite|entrance|basement|side|rear|lobby|room|level|#|between|corner/i.test(where);
}
/** "2ND FLOOR" as "2nd floor"; "AT 120TH STREET" as "At 120th Street". */
function titledLine(s: string): string {
  const t = titled(s);
  return t.length > 1 ? t[0]!.toUpperCase() + t.slice(1) : t;
}

/** Every open program on the city's list, as Help rows, read from the layer or from a saved copy. */
export async function foodHelpRows(opts: { json?: string } = {}): Promise<{ rows: FoodHelpRow[]; stamp: string }> {
  let raws: FoodRaw[];
  let stamp: string;
  if (opts.json) {
    raws = (await Bun.file(opts.json).json()) as FoodRaw[];
    stamp = new Date().toISOString().slice(0, 10);
  } else {
    const base = config.foodHelp.layer;
    type Body = { features?: { attributes: Record<string, unknown> }[]; exceededTransferLimit?: boolean };
    const attrs: Record<string, unknown>[] = [];
    for (let offset = 0; ; offset += 1000) {
      const u = new URL(base + "/query");
      u.searchParams.set("where", "status='Open'");
      u.searchParams.set("outFields", "*");
      u.searchParams.set("returnGeometry", "false");
      u.searchParams.set("orderByFields", "FID");
      u.searchParams.set("resultOffset", String(offset));
      u.searchParams.set("resultRecordCount", "1000");
      u.searchParams.set("f", "json");
      const body = await patiently(
        `Food Help NYC from ${offset}`,
        120_000,
        async (signal) => (await ok(await fetch(u, { signal })).json()) as Body,
      );
      attrs.push(...(body.features ?? []).map((f) => f.attributes));
      if (!body.exceededTransferLimit && (body.features?.length ?? 0) < 1000) break;
    }
    const edited = Math.max(...attrs.map((a) => Number(a.EditDate) || 0));
    stamp = new Date(edited > 0 ? edited : Date.now()).toISOString().slice(0, 10);
    raws = attrs.map(rawOf);
  }
  const rows = mergeSites(raws.map(foodRow).filter((r): r is FoodHelpRow => r !== null));
  // The city's map shows about 530 open programs; far fewer means the layer answered short.
  if (!opts.json && rows.length < 300) throw new Error(`food: only ${rows.length} programs, expected about 530`);
  const nth = rows.filter((r) => r.schedules.some((s) => s.nth)).length;
  const unsure = rows.filter((r) => r.unsure).length;
  log(
    `food: ${rows.length} programs (${nth} on set weeks of the month, ${unsure} with hours to check), list as of ${stamp}`,
  );
  return { rows, stamp };
}
