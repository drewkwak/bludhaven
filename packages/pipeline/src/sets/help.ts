// Free help: places that give help for free, from the agencies' own lists, as one set of points
// (@bludhaven/schema/help) for the map's Help layer. Each source has an adapter here that turns its
// rows into HelpRows of one kind. Restrooms keep their own set; food comes from its own builder.
//
// Sources (NYC Open Data):
//   Benefits: HRA SNAP centers (tc6u-8rnp), Benefits Access Centers (9d9t-bmk7), Medicaid offices (ibs4-k445)
//   Shelter:  DHS drop-in centers (bmxf-3rd4); cooling centers from NYC Emergency Management's Cool
//             Options finder, in summer only (they open in heat emergencies)
//   Health:   NYC Health + Hospitals hospitals and community health centers (Facilities Database)
//   Legal:    Family Justice Centers, the city's walk-in centers for domestic and gender-based violence (xggi-kgx9)
//   Wi-Fi:    public libraries from the Facilities Database (ji82-xba5), live LinkNYC kiosks (n6c5-95xh, daily status)
//   Food:     Food Help NYC, HRA's list of open pantries and soup kitchens (sets/food.ts)
// Individual shelters are never listed: their addresses are kept private for the people living there.
import { log } from "../log";
import { config } from "../config";
import { ok, patiently } from "../sources/socrata/meta";
import { openStore, publishDataset, putHashed } from "../publish/publish";
import { parseHours } from "@bludhaven/schema/restrooms";
import {
  HELP_FLAG,
  HELP_KINDS,
  type HelpKind,
  type HelpRow,
  type HelpSchedule,
  type HelpSet,
  type HelpSource,
} from "@bludhaven/schema/help";
import { pull, str, type Want } from "./projects";
import { FOOD_HELP_SOURCE, foodHelpRows, type FoodHelpRow } from "./food";

/** One place before the set gives it indexes: what every adapter returns. */
export interface HelpPlace {
  kind: HelpKind;
  sub: string;
  lon: number;
  lat: number;
  name: string;
  address: string | null;
  phone: string | null;
  link: string | null;
  schedules: HelpSchedule[] | null;
  hours: string | null;
  note: string | null;
  flags: number;
}

/** A source: its Open Data id, the columns it needs, which rows, and its adapter. */
interface Source {
  id: string;
  agency: string;
  name: string;
  want: Want;
  where?: (cols: Record<string, string>) => string;
  /** The rough count the agency lists; a build far below it is refused rather than published. */
  expect: number;
  row: (r: Record<string, unknown>) => HelpPlace | null;
  /**
   * Lists that carry one site twice (from two feeds) merge places this close, in metres, keeping the
   * first (rows are taken in `rank` order, lowest first) and filling its gaps from the others.
   */
  merge?: number;
  rank?: (r: Record<string, unknown>) => number;
  /** After merging: the places to keep (a hospital nobody can walk into is left out). */
  keep?: (p: HelpPlace) => boolean;
}

export const text = (v: unknown, max: number) => {
  const s = str(v).replace(/\s+/g, " ").replace(/Â/g, "").trim();
  return s ? s.slice(0, max) : null;
};

/**
 * Title case for lists that shout ("FORT WASHINGTON LIBRARY"); mixed-case names are left alone, and
 * an abbreviation in parentheses ("(SNFL)") keeps its capitals.
 */
export function tidyName(s: string): string {
  if (s !== s.toUpperCase()) return s;
  return s
    .split(/(\([A-Z0-9]{2,6}\))/)
    .map((part, i) => (i % 2 ? part : titleCase(part)))
    .join("");
}

function titleCase(s: string): string {
  return s
    .toLowerCase()
    .replace(/\b([a-z])/g, (c) => c.toUpperCase())
    .replace(/\b(Nyc|Nypl|Hra|Snap|Ii|Iii)\b/g, (w) => w.toUpperCase());
}

/** A place inside the city, or null. */
export function lonLat(r: Record<string, unknown>): [number, number] | null {
  const lon = Number(str(r.lon));
  const lat = Number(str(r.lat));
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || lon > -73.6 || lon < -74.3 || lat < 40.45 || lat > 40.95)
    return null;
  return [Math.round(lon * 1e6) / 1e6, Math.round(lat * 1e6) / 1e6];
}

/** The first phone number in text like "Phone: 929-252-7310 | 929-252-7311 Fax: ...". */
export function phoneOf(v: unknown): string | null {
  const m = /(\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4})/.exec(str(v).split(/fax/i)[0] ?? "");
  return m ? m[1]!.replace(/[^\d]/g, "").replace(/(\d{3})(\d{3})(\d{4})/, "$1-$2-$3") : null;
}

/** Hours from free text: the whole text if it reads ("Monday-Friday 8:30am to 5:00pm"), else the first time range in it. */
const SHORT_DAY: Record<string, string> = { m: "Mon", tu: "Tue", w: "Wed", th: "Thu", f: "Fri", sa: "Sat", su: "Sun" };

export function scheduleOf(raw: string | null): HelpSchedule[] | null {
  if (!raw) return null;
  // One- and two-letter day ranges ("M-F - 9 AM - 5 PM") as the hours parser reads them ("Mon-Fri 9 AM - 5 PM").
  const tidy = raw
    .replace(/[–—]/g, "-")
    .replace(/\b(m|tu|w|th|f|sa|su)\s*-\s*(m|tu|w|th|f|sa|su)\b\s*-?\s*/gi, (_, a: string, b: string) =>
      `${SHORT_DAY[a.toLowerCase()]}-${SHORT_DAY[b.toLowerCase()]} `,
    );
  const whole = parseHours(tidy);
  if (whole) return [{ what: null, week: whole.week, nth: null }];
  // Only a time range: every day, unless the text names days the parser couldn't read.
  if (/\b(mon|tues?|wed|thu|thur|thurs|fri|sat|sun)(day)?s?\b/i.test(tidy)) return null;
  const range = /(\d{1,2}(?::\d{2})?\s*[ap]\.?\s*m\.?)\s*(?:-|to)\s*(\d{1,2}(?::\d{2})?\s*[ap]\.?\s*m\.?)/i.exec(tidy);
  const part = range ? parseHours(`${range[1]!.replace(/\./g, "")} - ${range[2]!.replace(/\./g, "")}`) : null;
  return part ? [{ what: null, week: part.week, nth: null }] : null;
}

const place = (
  kind: HelpKind,
  sub: string,
  r: Record<string, unknown>,
  extra: Partial<HelpPlace>,
): HelpPlace | null => {
  const at = lonLat(r);
  const name = text(r.name, 120);
  if (!at || !name) return null;
  return {
    kind,
    sub,
    lon: at[0],
    lat: at[1],
    name: tidyName(name),
    address: text(r.address, 120),
    phone: null,
    link: null,
    schedules: null,
    hours: null,
    note: null,
    flags: 0,
    ...extra,
  };
};

/**
 * Offices that serve only people sent to them or one group's paperwork ("Primarily serves ACS youth
 * that have been referred", call centers, a transportation unit): not a door to walk up to.
 */
export const backOffice = (name: string, comments: string) =>
  /\bprimarily\b|\breferred\b/i.test(comments) || /\bcall cent(er|re)\b|\bunit\b/i.test(name);

/** HRA's offices: hours in a comments column, phone in another. */
const hra = (sub: string) => (r: Record<string, unknown>) => {
  if (backOffice(str(r.name), str(r.hours))) return null;
  const hours = text(r.hours, 200);
  return place("benefits", sub, r, {
    phone: phoneOf(r.phone),
    hours,
    schedules: scheduleOf(hours),
    flags: HELP_FLAG.walkIn,
  });
};

const HRA_WANT: Want = {
  name: ["facility_name", "name_of_medicaid_office"],
  address: ["street_address", "office_address"],
  phone: ["phone_number_s", "phone_number"],
  hours: ["comments"],
  lat: ["latitude"],
  lon: ["longitude"],
};

/** NYC Health + Hospitals: care whatever a patient's insurance or immigration status. */
const HH_NOTE = "Care whatever your insurance or immigration status; NYC Care if you can't get insurance";
/** FacDB's cleaner of the two feeds it holds for these sites (full street addresses). */
const HH_CLEAN = new Set(["HOSPITAL", "DIAGNOSTIC AND TREATMENT CENTER"]);

/** A public hospital (with an emergency room when FacDB lists it as acute care) or a community health center. */
export function hhPlace(r: Record<string, unknown>): HelpPlace | null {
  const type = str(r.type).toUpperCase();
  const er = type === "ACUTE CARE HOSPITAL";
  const hospital = er || type === "HOSPITAL";
  return place("health", hospital ? "Public hospital" : "Community health center", r, {
    note: er ? `Emergency room open 24 hours. ${HH_NOTE}` : HH_NOTE,
    flags: er ? HELP_FLAG.always : 0,
  });
}

/**
 * A site someone can walk into: a community health center, or a hospital with an emergency room.
 * A hospital FacDB lists only as a hospital, with no acute-care listing at its site, is long-term
 * care (a specialty or nursing facility), admitted by referral.
 */
export const hhWalkIn = (p: HelpPlace) => p.sub !== "Public hospital" || (p.flags & HELP_FLAG.always) !== 0;

export const SOURCES: Source[] = [
  { id: "tc6u-8rnp", agency: "HRA", name: "HRA SNAP centers", want: HRA_WANT, expect: 10, row: hra("SNAP center") },
  {
    id: "9d9t-bmk7",
    agency: "HRA",
    name: "HRA Benefits Access Centers",
    want: HRA_WANT,
    expect: 15,
    row: hra("Benefits Access Center"),
  },
  {
    id: "ibs4-k445",
    agency: "HRA",
    name: "HRA Medicaid offices",
    want: HRA_WANT,
    expect: 8,
    row: hra("Medicaid office"),
  },
  {
    id: "bmxf-3rd4",
    agency: "DHS",
    name: "DHS drop-in centers",
    want: { name: ["center_name"], address: ["address"], hours: ["comments"], lat: ["latitude"], lon: ["longitude"] },
    expect: 6,
    row: (r) => dropIn(r),
  },
  {
    id: "ji82-xba5",
    agency: "City Planning",
    name: "Public libraries (Facilities Database)",
    want: { name: ["facname"], address: ["address"], sub: ["facsubgrp"], lat: ["latitude"], lon: ["longitude"] },
    where: (c) => `${c.sub} = 'PUBLIC LIBRARIES'`,
    expect: 200,
    row: (r) => place("wifi", "Library", r, { note: "Free Wi-Fi and computers", flags: HELP_FLAG.walkIn }),
  },
  {
    id: "ji82-xba5",
    agency: "City Planning",
    name: "NYC Health + Hospitals sites (Facilities Database)",
    want: {
      name: ["facname"],
      address: ["address"],
      sub: ["facsubgrp"],
      type: ["factype"],
      op: ["opabbrev"],
      lat: ["latitude"],
      lon: ["longitude"],
    },
    where: (c) =>
      `${c.op} = 'NYCHHC' AND ${c.sub} = 'HOSPITALS AND CLINICS' AND ${c.type} in ('HOSPITAL', 'ACUTE CARE HOSPITAL', 'DIAGNOSTIC AND TREATMENT CENTER', 'DIAGNOSTIC & TREATMENT CENTER')`,
    expect: 15,
    row: hhPlace,
    merge: 150,
    rank: (r) => (HH_CLEAN.has(str(r.type).toUpperCase()) ? 0 : 1),
    keep: hhWalkIn,
  },
  {
    id: "xggi-kgx9",
    agency: "ENDGBV",
    name: "Family Justice Centers",
    want: {
      boro: ["borough"],
      name: ["facility_name"],
      address: ["street_address"],
      phone: ["telephone_number"],
      hours: ["timings"],
      lat: ["latitude"],
      lon: ["longitude"],
    },
    expect: 5,
    row: (r) => {
      const hours = text(r.hours, 120);
      const boro = text(r.boro, 20);
      return place("legal", "Family Justice Center", { ...r, name: boro ? `Family Justice Center, ${boro}` : r.name }, {
        phone: phoneOf(r.phone),
        hours,
        schedules: scheduleOf(hours),
        note: "Free, confidential help with domestic and gender-based violence: legal help, counseling, safety planning. Walk in, any immigration status",
        flags: HELP_FLAG.walkIn,
      });
    },
  },
  {
    // The daily status feed, not the kiosk locations table (s4kf-3yrf), which stopped updating.
    id: "n6c5-95xh",
    agency: "OTI",
    name: "LinkNYC kiosk status",
    want: { address: ["address"], status: ["status"], lat: ["latitude"], lon: ["longitude"] },
    where: (c) => `${c.status} = 'Live'`,
    expect: 1500,
    row: (r) =>
      place(
        "wifi",
        "LinkNYC",
        { ...r, name: `LinkNYC, ${tidyName(str(r.address))}` },
        {
          note: "Free Wi-Fi, phone calls and charging",
          flags: HELP_FLAG.always | HELP_FLAG.small,
        },
      ),
  },
];

/** A drop-in center: some are open around the clock, some all day and around the clock in winter. */
export function dropIn(r: Record<string, unknown>): HelpPlace | null {
  const hours = text(r.hours, 200);
  const h = (hours ?? "").toLowerCase();
  const allYear = /24 hours/.test(h) && !/\bfrom\b/.test(h);
  const winter = /24 hours during winter/.test(h);
  return place("shelter", "Drop-in center", r, {
    hours,
    schedules: allYear ? null : scheduleOf(hours),
    note: "Showers, meals, a place to rest; help finding a bed",
    flags: HELP_FLAG.walkIn | (allYear ? HELP_FLAG.always : 0) | (winter ? HELP_FLAG.winter24 : 0),
  });
}

/** A Food Help NYC program as a place: its tags (Halal, Kosher...) lead the note; unsure hours say call ahead. */
export function foodPlace(r: FoodHelpRow): HelpPlace {
  const note = [r.tags.join(" · "), r.note].filter(Boolean).join(". ") || null;
  return {
    kind: "food",
    sub: r.sub,
    lon: r.lon,
    lat: r.lat,
    name: r.name,
    address: r.address,
    phone: r.phone,
    link: r.link,
    schedules: r.schedules.length ? r.schedules.map((s) => ({ what: s.what, week: s.week, nth: s.nth })) : null,
    hours: r.hours,
    note,
    flags: HELP_FLAG.walkIn | (r.unsure ? HELP_FLAG.check : 0),
  };
}

const metres = (a: HelpPlace, b: HelpPlace) => {
  const dx = (a.lon - b.lon) * 84_300;
  const dy = (a.lat - b.lat) * 111_200;
  return Math.hypot(dx, dy);
};

/**
 * One place per site when a list holds a site twice: the first of a group within `within` metres
 * stays, takes the others' flags, fills its empty fields from them, and takes the note of one that
 * is open around the clock (an acute-care listing that says the emergency room is).
 */
export function mergeNear(places: HelpPlace[], within: number): HelpPlace[] {
  const out: HelpPlace[] = [];
  for (const p of places) {
    const same = out.find((q) => q.kind === p.kind && q.sub === p.sub && metres(q, p) <= within);
    if (!same) {
      out.push({ ...p });
      continue;
    }
    if (p.flags & HELP_FLAG.always && !(same.flags & HELP_FLAG.always)) same.note = p.note;
    same.flags |= p.flags;
    same.address ??= p.address;
    same.phone ??= p.phone;
    same.link ??= p.link;
    same.hours ??= p.hours;
    same.schedules ??= p.schedules;
  }
  return out;
}

/**
 * One place when two lists carry the same office (HRA's SNAP list and its Benefits Access Center list
 * both name "Benefits Access Center Lower Manhattan"): same kind, same name, a short walk apart. The
 * first list's entry stays and fills its gaps from the other.
 */
export function sameAcross<T extends { p: HelpPlace }>(rows: T[], within = 60): T[] {
  const key = (p: HelpPlace) => p.name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const out: T[] = [];
  for (const r of rows) {
    const same = out.find((q) => q.p.kind === r.p.kind && key(q.p) === key(r.p) && metres(q.p, r.p) <= within);
    if (!same) {
      out.push(r);
      continue;
    }
    same.p.flags |= r.p.flags;
    same.p.address ??= r.p.address;
    same.p.phone ??= r.p.phone;
    same.p.hours ??= r.p.hours;
    same.p.schedules ??= r.p.schedules;
  }
  return out;
}

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

/** "09:00 AM" as minutes after midnight. */
function clockOf(v: unknown): number | null {
  const m = /^(\d{1,2}):(\d{2})\s*([AP])M$/i.exec(str(v).trim());
  if (!m) return null;
  const h = (Number(m[1]) % 12) + (m[3]!.toUpperCase() === "P" ? 12 : 0);
  return h * 60 + Number(m[2]);
}

/** A cooling center from the Cool Options layer: its weekly hours, and that it opens only in a heat emergency. */
export function coolingPlace(a: Record<string, unknown>, at: { x: number; y: number }): HelpPlace | null {
  const week = DAYS.map((d) => {
    const o = clockOf(a[`cc_${d}_open1`]);
    const c = clockOf(a[`cc_${d}_close1`]);
    return o != null && c != null && c > o ? [[o, c] as [number, number]] : [];
  });
  const boro = text(a.Borough_name, 20);
  return place(
    "shelter",
    "Cooling center",
    {
      name: a.Facility_name,
      address: [text(a.Address, 80), boro].filter(Boolean).join(", "),
      lon: at.x,
      lat: at.y,
    },
    {
      phone: phoneOf(a.Phone),
      schedules: week.some((d) => d.length) ? [{ what: null, week, nth: null }] : null,
      note: [
        "Opens only when the city opens cooling centers in a heat emergency; call 311 to check",
        a.Pet_friendly === "Yes" ? "Pets welcome" : null,
        a.Accessible === "Yes" ? "Wheelchair accessible" : null,
      ]
        .filter(Boolean)
        .join(". "),
      flags: HELP_FLAG.walkIn | HELP_FLAG.activated,
    },
  );
}

/** Cooling season: the city opens cooling centers in heat emergencies, June through September. */
export const coolingSeason = (d: Date) => d.getUTCMonth() >= 5 && d.getUTCMonth() <= 8;

/** The Cool Options layer's cooling centers, with the day the layer was last edited. */
async function coolingCenters(): Promise<{ places: HelpPlace[]; stamp: string }> {
  const base = config.coolOptions.layer;
  type Body = {
    features?: { attributes: Record<string, unknown>; geometry?: { x: number; y: number } }[];
    exceededTransferLimit?: boolean;
  };
  const places: HelpPlace[] = [];
  for (let offset = 0; ; offset += 1000) {
    const u = new URL(base + "/query");
    u.searchParams.set("where", "Space_type='Cooling Center'");
    u.searchParams.set("outFields", "*");
    u.searchParams.set("outSR", "4326");
    u.searchParams.set("orderByFields", "OBJECTID");
    u.searchParams.set("resultOffset", String(offset));
    u.searchParams.set("resultRecordCount", "1000");
    u.searchParams.set("f", "json");
    const body = await patiently(
      `Cool Options from ${offset}`,
      120_000,
      async (signal) => (await ok(await fetch(u, { signal })).json()) as Body,
    );
    for (const f of body.features ?? []) {
      const p = f.geometry ? coolingPlace(f.attributes, f.geometry) : null;
      if (p) places.push(p);
    }
    if (!body.exceededTransferLimit && (body.features?.length ?? 0) < 1000) break;
  }
  const meta = await patiently(
    "Cool Options layer",
    60_000,
    async (signal) =>
      (await ok(await fetch(`${base}?f=json`, { signal })).json()) as { editingInfo?: { dataLastEditDate?: number } },
  );
  const edited = meta.editingInfo?.dataLastEditDate;
  return { places, stamp: new Date(edited ?? Date.now()).toISOString().slice(0, 10) };
}

/** Places to rows: kinds, subs and sources as indexes, sorted by kind then name. */
export function toSet(places: { src: number; p: HelpPlace }[], srcs: HelpSource[]): HelpSet {
  const subs = [...new Set(places.map((x) => x.p.sub))].sort();
  const rows: HelpRow[] = places
    .sort(
      (a, b) =>
        HELP_KINDS.indexOf(a.p.kind) - HELP_KINDS.indexOf(b.p.kind) ||
        a.p.name.localeCompare(b.p.name) ||
        a.p.lon - b.p.lon,
    )
    .map(({ src, p }) => [
      p.lon,
      p.lat,
      HELP_KINDS.indexOf(p.kind),
      subs.indexOf(p.sub),
      p.name,
      p.address,
      p.phone,
      p.link,
      p.schedules,
      p.hours,
      p.note,
      p.flags,
      src,
    ]);
  return { v: 1, subs, srcs, rows };
}

export async function buildHelp(opts: { foodJson?: string } = {}) {
  const places: { src: number; p: HelpPlace }[] = [];
  const srcs: HelpSource[] = [];
  // Food first: the city's own Food Help NYC list (a saved copy with --food-json, for machines that can't reach it).
  const food = await foodHelpRows({ json: opts.foodJson });
  const fsrc =
    srcs.push({
      id: "foodhelp",
      agency: "HRA",
      name: FOOD_HELP_SOURCE.name,
      url: FOOD_HELP_SOURCE.url,
      as_of: food.stamp,
    }) - 1;
  for (const r of food.rows) places.push({ src: fsrc, p: foodPlace(r) });
  log(`help: food ${food.rows.length}`);
  for (const s of SOURCES) {
    const got = await pull(s.id, s.want, s.where ?? (() => "1=1"));
    const ranked = s.rank ? [...got.rows].sort((a, b) => s.rank!(a) - s.rank!(b)) : got.rows;
    const each = ranked.map(s.row).filter((p) => p !== null);
    const merged = s.merge ? mergeNear(each, s.merge) : each;
    const rows = s.keep ? merged.filter(s.keep) : merged;
    if (rows.length < s.expect)
      throw new Error(`help: ${s.name} has ${rows.length} places, expected at least ${s.expect}`);
    const src =
      srcs.push({
        id: s.id,
        agency: s.agency,
        name: s.name,
        url: `https://data.cityofnewyork.us/d/${s.id}`,
        as_of: got.stamp,
      }) - 1;
    for (const p of rows) places.push({ src, p });
    log(`help: ${s.name} ${rows.length}`);
  }
  // Cooling centers open only in heat emergencies; out of season they aren't listed at all.
  if (coolingSeason(new Date())) {
    const cool = await coolingCenters();
    if (cool.places.length < 200)
      throw new Error(`help: Cool Options has ${cool.places.length} cooling centers, expected at least 200`);
    const src =
      srcs.push({
        id: "cooloptions",
        agency: "NYCEM",
        name: "Cool Options (NYC Emergency Management)",
        url: "https://finder.nyc.gov/coolingcenters/",
        as_of: cool.stamp,
      }) - 1;
    for (const p of cool.places) places.push({ src, p });
    log(`help: cooling centers ${cool.places.length}`);
  } else log("help: cooling centers left out (they open in summer heat emergencies only)");
  const set = toSet(sameAcross(places), srcs);
  const byKind = Object.fromEntries(
    HELP_KINDS.map((k, i) => [k, set.rows.filter((r) => r[2] === i).length]).filter(([, n]) => n),
  );
  const store = openStore();
  const rel = await putHashed(store, "sets", "help", "json", JSON.stringify(set));
  const v = await publishDataset(store, {
    dataset: "help",
    refreshed_at: new Date().toISOString(),
    source_updated_at: Object.fromEntries(srcs.map((s) => [s.id, s.as_of])),
    watermark: null,
    inputs: Object.fromEntries(srcs.map((s) => [s.id, s.url])),
    years: {},
    breaks: {},
    cubes: {},
    files: { set: rel },
    headline: { places: set.rows.length, ...byKind },
    changes: { kind: "publish", summary: `${set.rows.length.toLocaleString("en-US")} free help places` },
  });
  log(`help: ${set.rows.length} places ${JSON.stringify(byKind)}; ${v}`);
}
