// Free help: places that give help for free, from the agencies' own lists, as one set of points
// (@bludhaven/schema/help) for the map's Help layer. Each source has an adapter here that turns its
// rows into HelpRows of one kind. Restrooms keep their own set; food comes from its own builder.
//
// Sources (NYC Open Data):
//   Benefits: HRA SNAP centers (tc6u-8rnp), Benefits Access Centers (9d9t-bmk7), Medicaid offices (ibs4-k445)
//   Shelter:  DHS drop-in centers (bmxf-3rd4)
//   Wi-Fi:    public libraries from the Facilities Database (ji82-xba5), live LinkNYC kiosks (s4kf-3yrf)
//   Food:     Food Help NYC, HRA's list of open pantries and soup kitchens (sets/food.ts)
// Individual shelters are never listed: their addresses are kept private for the people living there.
import { log } from "../log";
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
export function scheduleOf(raw: string | null): HelpSchedule[] | null {
  if (!raw) return null;
  const whole = parseHours(raw.replace(/[–—]/g, "-"));
  if (whole) return [{ what: null, week: whole.week, nth: null }];
  const range = /(\d{1,2}(?::\d{2})?\s*[ap]\.?\s*m\.?)\s*(?:-|to)\s*(\d{1,2}(?::\d{2})?\s*[ap]\.?\s*m\.?)/i.exec(raw);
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

/** HRA's offices: hours in a comments column, phone in another. */
const hra = (sub: string) => (r: Record<string, unknown>) => {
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

export const SOURCES: Source[] = [
  { id: "tc6u-8rnp", agency: "HRA", name: "HRA SNAP centers", want: HRA_WANT, expect: 10, row: hra("SNAP center") },
  {
    id: "9d9t-bmk7",
    agency: "HRA",
    name: "HRA Benefits Access Centers",
    want: HRA_WANT,
    expect: 20,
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
    id: "s4kf-3yrf",
    agency: "OTI",
    name: "LinkNYC kiosks",
    want: { address: ["street_address"], status: ["link_installation_status"], lat: ["latitude"], lon: ["longitude"] },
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
    const rows = got.rows.map(s.row).filter((p) => p !== null);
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
  const set = toSet(places, srcs);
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
