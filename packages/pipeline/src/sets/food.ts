// Free food: the city's Food Help NYC list (HRA's Community Food Connection programs: food pantries
// and soup kitchens), as rows for the shared Help set.
import { config } from "../config";
import { pullArcgisLayer } from "../io/fetch";
import { inCity, round } from "../io/fields";
import { log } from "../log";

export const FOOD_HELP_SOURCE = { name: "Food Help NYC (NYC HRA)", url: "https://finder.nyc.gov/foodhelp/" } as const;

type Interval = [open: number, close: number];
type Week = Interval[][];
export const LAST_WEEK = 32;

export interface FoodSchedule {
  what: "Pantry" | "Kitchen";
  week: Week;
  nth: number[] | null;
}

export interface FoodHelpRow {
  lon: number; lat: number; sub: string; name: string; address: string | null; phone: string | null;
  link: string | null; schedules: FoodSchedule[]; hours: string | null; note: string | null;
  tags: string[]; unsure: 0 | 1;
}

export type FoodRaw = [
  lon: number, lat: number, name: string, fp: string, sk: string, phone: string, address: string,
  zip: number | string, where: string, fpHours: string, skHours: string, fpNote: string, skNote: string,
];

const DAY3 = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const DAY_NAME = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const LIST_DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const clockText = (m: number) => {
  const h = Math.floor(m / 60) % 24, mm = m % 60;
  return `${h % 12 || 12}${mm ? `:${String(mm).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
};
const textOf = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");

function hhmm(v: unknown): string | null {
  const m = /^(\d{1,2}):(\d{2})\s*([AP])/i.exec(textOf(v));
  if (!m) return null;
  const h = (Number(m[1]) % 12) + (m[3]!.toUpperCase() === "P" ? 12 : 0);
  return `${String(h).padStart(2, "0")}${m[2]}`;
}

/** The layer's attributes as a FoodRaw. */
export function rawOf(a: Record<string, unknown>): FoodRaw {
  const hours = (p: "fp" | "sk") =>
    LIST_DAYS.flatMap((d) => [1, 2, 3].flatMap((i) => {
      const o = hhmm(a[`${p}_${d}_open${i}`]), c = hhmm(a[`${p}_${d}_close${i}`]);
      return o && c ? [`${d}${o}-${c}`] : [];
    })).join(" ");
  const s = textOf;
  return [
    round(Number(a.lon), 6), round(Number(a.lat), 6), s(a.program), s(a.type_fp), s(a.type_sk), s(a.org_phone),
    s(a.distadd).replace(/,\s*(New York|NY)\s*,\s*\d{5}(,\s*USA)?\s*$/i, ""), s(a.distzip), s(a.dist_location_info),
    hours("fp"), hours("sk"), s(a.fp_notes), s(a.sk_notes),
  ];
}

/** "tue0900-1100 sat1330-1630" as a week, Sunday first. */
export function weekOf(text: string): { week: Week; starts: [number, number][] } {
  const week: Week = DAY3.map(() => []), starts: [number, number][] = [];
  for (const t of text.split(/\s+/).filter(Boolean)) {
    const m = /^([a-z]{3})(\d{2})(\d{2})-(\d{2})(\d{2})$/.exec(t);
    const d = m ? DAY3.indexOf(m[1]!) : -1;
    if (!m || d < 0) continue;
    let o = Number(m[2]) * 60 + Number(m[3]), c = Number(m[4]) * 60 + Number(m[5]);
    if (c === 0) c = 1440;
    if (c < o && c + 720 > o) c += 720;
    if (o < 300 && o + 720 < c) o += 720;
    if (c <= o) { starts.push([d, o]); continue; }
    week[d]!.push([o, c]);
  }
  for (const d of week) d.sort((x, y) => x[0] - y[0]);
  return { week, starts };
}

const DAY_WORD: Record<string, number> = {
  sun: 0, sunday: 0, sundays: 0, mon: 1, monday: 1, mondays: 1, "monday's": 1,
  tue: 2, tues: 2, tuesday: 2, tuesdays: 2, wed: 3, weds: 3, wednesday: 3, wednesdays: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4, thursdays: 4, fri: 5, friday: 5, fridays: 5, sat: 6, saturday: 6, saturdays: 6,
};
const ORD_WORD: Record<string, number> = {
  "1st": 1, first: 1, "1": 1, "2nd": 2, second: 2, "2": 2, "2rd": 2,
  "3rd": 3, third: 3, "3": 3, "4th": 4, fourth: 4, "4": 4, "5th": 5, fifth: 5, "5": 5,
};
const FILLER = new Set("only open opens operate operates distributes distribution are on the of in a for month monthly each every once and & food pantry soup kitchen".split(" "));
const UNSURE = /\b(every other|other week|biweekly|appt|appointment|seniors?|members?|registered|referral)\b/;

/** A note's weeks of the month, per weekday, for the days the week opens. */
export function readNote(note: string, week: Week): { nth: number[] | null; unsure: boolean } {
  const t = ` ${note.toLowerCase()} `
    .replace(/\d{1,2}(:\d{2})?\s*(am|pm)?\s*-\s*\d{1,2}(:\d{2})?\s*(am|pm)/g, " ")
    .replace(/[(),.:]/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return { nth: null, unsure: false };
  if (UNSURE.test(t) || /\b\d\s+last\b/.test(t)) return { nth: null, unsure: true };
  const open = week.map((d) => d.length > 0), tokens = t.split(" ").filter((w) => !FILLER.has(w));
  const masks: (number | null)[] = DAY3.map(() => null);
  let pending: number[] = [], last: number[] | null = null, not = false, sawWeek = false;
  const apply = (days: number[], weeks: number[]) => {
    for (const d of days) {
      if (not) {
        let m = 31;
        for (const p of weeks) if (p <= 5) m &= ~(1 << (p - 1));
        masks[d] = m;
      } else {
        let m = 0;
        for (const w of weeks) m |= w === 6 ? LAST_WEEK : 1 << (w - 1);
        masks[d] = (masks[d] ?? 0) | m;
      }
    }
  };
  for (let i = 0; i < tokens.length; i++) {
    const w = tokens[i]!;
    if (w === "not" || w === "no" || w === "closed" || w === "except") { not = true; continue; }
    if (w === "last") { pending.push(6); sawWeek = true; continue; }
    if (w in ORD_WORD) { pending.push(ORD_WORD[w]!); sawWeek = true; continue; }
    if (w === "or" || w === "week" || w === "weeks") continue;
    if (w in DAY_WORD) {
      const d = DAY_WORD[w]!;
      if (!open[d]) return { nth: null, unsure: true };
      last = [d];
      if (pending.length) { apply([d], pending); if (tokens[i + 1] !== "or") pending = []; }
      else if (masks[d] == null) masks[d] = 0;
      continue;
    }
    return { nth: null, unsure: true };
  }
  if (pending.length) apply(last ?? open.flatMap((o, d) => (o ? [d] : [])), pending);
  if (!sawWeek) return { nth: null, unsure: false };
  const nth = masks.map((m) => (m == null || (m & 31) === 31 ? 0 : m));
  return { nth: nth.some((m) => m) ? nth : null, unsure: false };
}

const SMALL = new Set("of the and in for to at on a an by with de del para".split(" "));
const ABBREV = new Set("st mt dr rd ln pl blvd pkwy hwy fl ft svcs svc jr sr bklyn ctr hgts".split(" "));
const ACRONYMS = new Set("aids hiv icna ymca camba payo copo opin faic acqc amphs nyu nia nyc usa sda ame mas vfw crw uc lt rc fp sk us ny cfc cdc".split(" "));

export function titled(s: string): string {
  const t = s.replace(/\s+/g, " ").trim(), mixed = /[a-z]/.test(t);
  return t.split(" ").map((orig, i) => {
    if (mixed && !/^[A-Z]{4,}$/.test(orig)) return orig;
    return orig.toLowerCase().replace(/[a-z0-9.'&-]+/g, (word) => {
      const bare = word.replace(/[^a-z0-9]/g, "");
      if (/^\d+(st|nd|rd|th)$/.test(bare)) return word;
      if (/\d/.test(bare) || /^([a-z]\.){2,}[a-z]?\.?$/.test(word)) return word.toUpperCase();
      if (ACRONYMS.has(bare) || (bare.length > 1 && !ABBREV.has(bare) && !/[aeiouy]/.test(bare))) return word.toUpperCase();
      if (bare.length === 1 && i > 0 && !SMALL.has(bare)) return word.toUpperCase();
      if (i > 0 && SMALL.has(bare)) return word;
      return word.split(/([-'])/).map((p) => (p.length > 1 || (p.length === 1 && /[a-z]/.test(p) && p !== "s") ? p[0]!.toUpperCase() + p.slice(1) : p)).join("");
    });
  }).join(" ");
}

export function nameOf(raw: string): string {
  return titled(
    raw
      .replace(/\(\s*(fp|sk|fph|fpk|fpm|fpha|skk|skm|fp\s*&\s*sk|bk|bx|qn|si|bklyn|\d{4,})\s*\)/gi, " ")
      .replace(/\s+-?\s*f\.?p\.?\s*$/i, "").replace(/\s+/g, " ").replace(/[\s-]+$/, "").trim(),
  );
}

function boroughOfZip(zip: string): string | null {
  const z = Number(zip.slice(0, 3));
  if (z >= 100 && z <= 102) return "Manhattan";
  if (z === 103) return "Staten Island";
  if (z === 104) return "Bronx";
  if (z === 112) return "Brooklyn";
  return [110, 111, 113, 114, 116].includes(z) ? "Queens" : null;
}

export function addressOf(raw: string, zip: string): string | null {
  const parts = raw.split(",").map((p) => p.trim()).filter(Boolean);
  const street = parts[0] ? titled(parts[0].replace(/\s+\d{5}$/, "")) : "";
  if (!street) return null;
  const place = parts[1];
  const named = place && /[a-z]/.test(place) && !/^(new york|ny)$/i.test(place) && !/\d/.test(place) ? place : null;
  const area = named ?? boroughOfZip(zip);
  return area ? `${street}, ${area}` : street;
}

export function phoneOf(raw: string): string | null {
  const m = /^\s*(\(\d{3}\)\s*\d{3}-\d{4})\s*(?:,\s*(\d+))?/.exec(raw);
  return !m ? null : m[2] ? `${m[1]} ext. ${m[2]}` : m[1]!;
}

const TAG_OF: Record<string, string> = { FPH: "Halal", FPK: "Kosher", SKK: "Kosher", FPM: "Mobile", SKM: "Mobile", FPHA: "HIV clients" };
const boroughish = (w: string) => !/\d|floor|fl\b|suite|entrance|basement|side|rear|lobby|room|level|#|between|corner/i.test(w);
const titledLine = (s: string) => { const t = titled(s); return t.length > 1 ? t[0]!.toUpperCase() + t.slice(1) : t; };

export function foodRow(r: FoodRaw): FoodHelpRow | null {
  const [lon, lat, rawName, fp, sk, phone, address, zip, where, fpHours, skHours, fpNote, skNote] = r;
  if (!inCity(lon, lat)) return null;
  const name = nameOf(rawName);
  if (!name) return null;
  const schedules: FoodSchedule[] = [], notes: string[] = [], hours: string[] = [];
  let unsure = false;
  for (const [what, type, times, rawNote] of [["Pantry", fp, fpHours, fpNote], ["Kitchen", sk, skHours, skNote]] as const) {
    if (!type) continue;
    const { week, starts } = weekOf(times);
    for (const [d, m] of starts) hours.push(`${what} ${DAY_NAME[d]} from ${clockText(m)}, closing time not listed`);
    if (starts.length) unsure = true;
    const note = noteText(rawNote);
    if (!week.some((d) => d.length)) { if (starts.length && note) notes.push(note); continue; }
    const read = note ? readNote(note, week) : { nth: null, unsure: false };
    schedules.push({ what, week, nth: read.nth });
    if (read.unsure) unsure = true;
    if (note && (read.unsure || !read.nth)) notes.push(note);
  }
  if (!schedules.length && !hours.length) return null;
  const kinds = new Set([...schedules.map((s) => s.what), ...(hours.length ? [fp ? "Pantry" : "Kitchen"] : [])]);
  const sub = kinds.size === 2 ? "Pantry and kitchen" : kinds.has("Kitchen") ? "Soup kitchen" : "Food pantry";
  const tags = [...new Set([TAG_OF[fp], TAG_OF[sk]].filter((t): t is string => !!t))];
  const whereText = where && !/^(at|near)\b/i.test(where) && where.toUpperCase() === where && boroughish(where) ? null : where;
  return {
    lon, lat, sub, name, address: addressOf(address, String(zip)), phone: phoneOf(phone), link: null, schedules,
    hours: hours.length ? hours.join("; ") : null,
    note: [whereText ? titledLine(whereText) : null, ...notes].filter(Boolean).join(" · ") || null,
    tags, unsure: unsure ? 1 : 0,
  };
}

export function noteText(raw: string): string {
  const t = raw.replace(/\s+/g, " ").trim();
  if (!t || /[a-z]/.test(t)) return t;
  const lower = t.toLowerCase().replace(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z']*/g, (w) => (w.startsWith("month") ? w : w[0]!.toUpperCase() + w.slice(1)));
  return lower[0]!.toUpperCase() + lower.slice(1);
}

export function mergeSites(rows: FoodHelpRow[]): FoodHelpRow[] {
  const out: FoodHelpRow[] = [];
  const key = (n: string) => n.toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\b(inc|the)\b/g, "").replace(/\s+/g, " ").trim();
  for (const r of rows) {
    const same = out.find((o) => o.lon === r.lon && o.lat === r.lat && (key(o.name).startsWith(key(r.name)) || key(r.name).startsWith(key(o.name))));
    if (!same) { out.push({ ...r, schedules: [...r.schedules], tags: [...r.tags] }); continue; }
    same.schedules.push(...r.schedules.filter((s) => !same.schedules.some((t) => t.what === s.what)));
    if (new Set(same.schedules.map((s) => s.what)).size === 2) same.sub = "Pantry and kitchen";
    if (key(r.name).length < key(same.name).length) same.name = r.name;
    same.tags = [...new Set([...same.tags, ...r.tags])];
    same.phone ??= r.phone;
    same.note = [...new Set([same.note, r.note].filter(Boolean))].join(" · ") || null;
    same.hours = [same.hours, r.hours].filter(Boolean).join("; ") || null;
    same.unsure = same.unsure || r.unsure ? 1 : 0;
  }
  return out;
}

export async function foodHelpRows(opts: { json?: string } = {}): Promise<{ rows: FoodHelpRow[]; stamp: string }> {
  let raws: FoodRaw[], stamp: string;
  if (opts.json) {
    raws = (await Bun.file(opts.json).json()) as FoodRaw[];
    stamp = new Date().toISOString().slice(0, 10);
  } else {
    const features = await pullArcgisLayer(config.foodHelp.layer, "status='Open'", {
      returnGeometry: false, orderByFields: "FID", label: "Food Help NYC",
    });
    const attrs = features.map((f) => f.attributes);
    const edited = Math.max(...attrs.map((a) => Number(a.EditDate) || 0));
    stamp = new Date(edited > 0 ? edited : Date.now()).toISOString().slice(0, 10);
    raws = attrs.map(rawOf);
  }
  const rows = mergeSites(raws.map(foodRow).filter((r): r is FoodHelpRow => r !== null));
  if (!opts.json && rows.length < 300) throw new Error(`food: only ${rows.length} programs, expected about 530`);
  const nth = rows.filter((r) => r.schedules.some((s) => s.nth)).length;
  const unsure = rows.filter((r) => r.unsure).length;
  log(`food: ${rows.length} programs (${nth} on set weeks of the month, ${unsure} with hours to check), list as of ${stamp}`);
  return { rows, stamp };
}
