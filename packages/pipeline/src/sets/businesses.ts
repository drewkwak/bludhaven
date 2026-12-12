// Businesses by name (ADR 0024): every restaurant DOHMH inspects and every business DCWP licenses,
// inspects or takes complaints about, so ⌘K finds a business by its name and /biz/{id} shows what
// the city's records say about it.
//
// Sources: DOHMH inspection results (43nn-pn8j), one row per violation cited; DCWP issued licenses
// (w7w3-xahh), inspections (jzhd-m6uv) and consumer complaints (nre2-6m2s), joined on DCWP's
// Business Unique ID.
//
// People are never named. DCWP licenses people as well as businesses: individual licenses are never
// read, a business whose id holds an individual license is dropped, and a DCWP business is kept only
// when it trades under a DBA name or its legal name carries a company word. Phone numbers are not
// selected.
import {
  businessShard,
  kindSlug,
  nameKeys,
  nameWords,
  NAME_STOP,
  type Business,
  type BusinessIndex,
  type DcwpComplaint,
  type DcwpInspection,
  type DcwpLicense,
  type FoodInspection,
  type KindEntry,
  type KindRow,
  type LotBusiness,
  type LotFile,
  type NameEntry,
} from "@bludhaven/schema/businesses";
import { log } from "../log";
import { hash8, openStore, publishDataset, PUB } from "../publish/publish";
import { pool } from "../publish/pool";
import { isoDay, pull, str, type Want } from "./projects";
import { refPath } from "../sources/points/refs";
import { binMap, condoMap } from "./lotstatus";

export const FOOD = "43nn-pn8j";
export const LICENSES = "w7w3-xahh";
export const DCWP_INSPECTIONS = "jzhd-m6uv";
export const COMPLAINTS = "nre2-6m2s";
/** DCWP inspections and complaints kept per business, newest first. */
export const PER_BUSINESS = 40;
/** DCWP inspections and complaints from this many years back. */
export const DCWP_YEARS = 6;

const FOOD_WANT: Want = {
  camis: ["camis"],
  dba: ["dba"],
  boro: ["boro"],
  building: ["building"],
  street: ["street"],
  zip: ["zipcode"],
  cuisine: ["cuisine_description"],
  date: ["inspection_date"],
  type: ["inspection_type"],
  action: ["action"],
  code: ["violation_code"],
  desc: ["violation_description"],
  crit: ["critical_flag"],
  score: ["score"],
  grade: ["grade"],
  bbl: ["bbl"],
  bin: ["bin"],
  lat: ["latitude"],
  lon: ["longitude"],
};
const LICENSE_WANT: Want = {
  uid: ["business_unique_id"],
  name: ["business_name"],
  dba: ["dba_trade_name"],
  cat: ["business_category"],
  nbr: ["license_nbr"],
  status: ["license_status"],
  created: ["license_creation_date"],
  expires: ["lic_expir_dd"],
  building: ["address_building"],
  street: ["address_street_name"],
  zip: ["address_zip"],
  boro: ["address_borough"],
  bbl: ["bbl"],
  bin: ["bin"],
  lat: ["latitude"],
  lon: ["longitude"],
};
const DCWP_INSP_WANT: Want = {
  uid: ["business_unique_id"],
  name: ["business_name"],
  dba: ["dba_trade_name"],
  cat: ["business_category"],
  date: ["date_of_occurrence"],
  type: ["inspection_type"],
  result: ["inspection_status"],
  building: ["building_no"],
  street: ["street_1"],
  zip: ["zip_code"],
  boro: ["borough"],
  bbl: ["bbl"],
  bin: ["bin"],
  lat: ["latitude"],
  lon: ["longitude"],
};
const COMPLAINT_WANT: Want = {
  uid: ["business_unique_id"],
  name: ["business_name"],
  cat: ["business_category"],
  date: ["intake_date"],
  complaint: ["complaint_code"],
  result: ["result"],
  refund: ["refund_amount"],
  building: ["building_nbr"],
  street: ["street1"],
  zip: ["postcode"],
  boro: ["borough"],
  bbl: ["bbl"],
  bin: ["bin"],
  lat: ["latitude"],
  lon: ["longitude"],
};

type Row = Record<string, unknown>;
const t = (v: unknown, max = 160) => {
  const s = str(v).replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
};
const num = (v: unknown) => {
  const s = str(v).replace(/[$,]/g, "").trim();
  const n = Number(s);
  return s && Number.isFinite(n) ? n : null;
};
const coord = (v: unknown, lo: number, hi: number) => {
  const n = num(v);
  return n != null && n > lo && n < hi ? Math.round(n * 1e5) / 1e5 : null;
};
const bbl10 = (v: unknown) => {
  const s = str(v).replace(/\.0+$/, "").trim();
  return /^[1-5]\d{9}$/.test(s) && !/^[1-5]0{5}/.test(s) ? s : null;
};
/** A seven-digit BIN; DOHMH and DCWP write x000000 for a building they couldn't place. */
const bin7 = (v: unknown) => {
  const s = str(v).replace(/\.0+$/, "").trim();
  return /^[1-5]\d{6}$/.test(s) && !/^[1-5]0{6}$/.test(s) ? s : null;
};
const BOROS: Record<string, string> = {
  MANHATTAN: "Manhattan",
  "NEW YORK": "Manhattan",
  BRONX: "Bronx",
  "THE BRONX": "Bronx",
  BROOKLYN: "Brooklyn",
  KINGS: "Brooklyn",
  QUEENS: "Queens",
  "STATEN ISLAND": "Staten Island",
  RICHMOND: "Staten Island",
  "1": "Manhattan",
  "2": "Bronx",
  "3": "Brooklyn",
  "4": "Queens",
  "5": "Staten Island",
};
const boroOf = (v: unknown) => BOROS[str(v).trim().toUpperCase()] ?? null;
const addressOf = (r: Row) => t([str(r.building).trim(), str(r.street).trim()].filter(Boolean).join(" "), 80);

/** Words that make a legal name a company's, not a person's. */
const COMPANY = new Set([
  "inc",
  "incorporated",
  "llc",
  "corp",
  "corporation",
  "co",
  "company",
  "ltd",
  "limited",
  "lp",
  "llp",
  "pllc",
  "pc",
  "plc",
  "group",
  "enterprise",
  "enterprises",
  "holding",
  "holdings",
  "associates",
  "partners",
  "partnership",
  "trust",
  "bank",
  "services",
  "service",
  "systems",
  "management",
  "industries",
  "international",
  "usa",
  "america",
  "store",
  "stores",
  "shop",
  "market",
  "deli",
  "grocery",
  "pharmacy",
  "restaurant",
  "parking",
  "garage",
  "wireless",
  "mobile",
  "auto",
  "motors",
  "cleaners",
  "laundromat",
]);
/** A legal name that can be shown: a company's (LLC, INC, CORP…), never a person's. */
export function companyName(name: string | null): boolean {
  if (!name) return false;
  const w = nameWords(name);
  return w.some((x) => COMPANY.has(x)) || /\bL\.?\s?L\.?\s?C\b|\bP\.?\s?C\.?$/i.test(name);
}

/** Two names are the same business: most of their words agree (stop words and company words aside). */
export function sameName(a: string, b: string): boolean {
  const key = (s: string) => new Set(nameWords(s).filter((w) => !NAME_STOP.has(w) && !COMPANY.has(w)));
  const x = key(a),
    y = key(b);
  if (!x.size || !y.size) return false;
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return both / Math.min(x.size, y.size) >= 0.75 || both / (x.size + y.size - both) >= 0.5;
}

/** The tag on a restaurant's search row: closed, its latest letter grade, or pending. */
function foodTag(insp: FoodInspection[], actions: string[]): string {
  const scored = insp.find((i) => i[2] != null);
  if (scored && /closed/i.test(actions[scored[4]] ?? "") && !/re-?opened/i.test(actions[scored[4]] ?? "")) return "X";
  const g = insp.find((i) => i[3])?.[3];
  return g === "A" || g === "B" || g === "C" ? g : g === "Z" || g === "P" ? "P" : "";
}

/** Restaurants from DOHMH's violation rows: one business per CAMIS, each inspection once, newest first. */
export function foodBusinesses(rows: Row[]) {
  const actions: string[] = [];
  const actionIdx = new Map<string, number>();
  const violations: Record<string, [string, boolean, string]> = {};
  const by = new Map<string, Row[]>();
  for (const r of rows) {
    const id = str(r.camis).trim();
    if (!/^\d{5,10}$/.test(id)) continue;
    (by.get(id) ?? by.set(id, []).get(id)!).push(r);
    const code = t(r.code, 8),
      d = isoDay(r.date) ?? "";
    if (code && t(r.desc) && (!violations[code] || violations[code][2] < d))
      violations[code] = [t(r.desc, 400)!, /^critical/i.test(str(r.crit)), d];
  }
  const out: Business[] = [];
  for (const [id, rs] of by) {
    const latest = rs.reduce((a, b) => (str(b.date) > str(a.date) ? b : a));
    const insp = new Map<
      string,
      { date: string; type: string; score: number | null; grade: string | null; action: string; codes: Set<string> }
    >();
    for (const r of rs) {
      const date = isoDay(r.date);
      // DOHMH dates new establishments not yet inspected 1900-01-01.
      if (!date || date < "1990") continue;
      const type = t(r.type, 80) ?? "";
      const k = `${date}|${type}`;
      const x =
        insp.get(k) ?? insp.set(k, { date, type, score: null, grade: null, action: "", codes: new Set() }).get(k)!;
      const s = num(r.score);
      if (s != null) x.score = Math.max(x.score ?? 0, s);
      const g = t(r.grade, 2);
      if (g && (!x.grade || g < x.grade)) x.grade = g;
      const a = t(r.action, 200) ?? "";
      if (a.length > x.action.length) x.action = a;
      const c = t(r.code, 8);
      if (c) x.codes.add(c);
    }
    const list: FoodInspection[] = [...insp.values()]
      .sort((a, b) => b.date.localeCompare(a.date) || b.type.localeCompare(a.type))
      .map((x) => {
        let ai = actionIdx.get(x.action);
        if (ai === undefined) actionIdx.set(x.action, (ai = actions.push(x.action) - 1));
        return [x.date, x.type, x.score, x.grade, ai, [...x.codes].sort()];
      });
    const name = t(latest.dba, 120);
    if (!name) continue;
    out.push({
      id,
      name,
      what: t(latest.cuisine, 60),
      address: addressOf(latest),
      boro: boroOf(latest.boro),
      zip: t(latest.zip, 5),
      bbl: bbl10(latest.bbl),
      ...(!bbl10(latest.bbl) && bin7(latest.bin) ? { bin: bin7(latest.bin)! } : {}),
      lon: coord(latest.lon, -74.3, -73.6),
      lat: coord(latest.lat, 40.4, 41.0),
      inspections: list,
    });
  }
  return {
    list: out,
    actions,
    violations: Object.fromEntries(Object.entries(violations).map(([k, v]) => [k, [v[0], v[1]] as [string, boolean]])),
  };
}

/**
 * DCWP businesses from its three tables, joined on Business Unique ID. `individual` holds the ids
 * with an individual license: those are people and are never kept.
 */
export function dcwpBusinesses(
  licenses: Row[],
  inspections: Row[],
  complaints: Row[],
  individual: Set<string>,
  since: string,
) {
  interface Acc {
    names: { name: string | null; dba: string | null; d: string }[];
    place: Row | null;
    placeD: string;
    cats: Set<string>;
    lic: DcwpLicense[];
    insp: DcwpInspection[];
    comp: DcwpComplaint[];
  }
  const by = new Map<string, Acc>();
  const acc = (r: Row, d: string) => {
    const uid = str(r.uid).trim();
    if (!/^BA-\d{1,9}-\d{4}$/.test(uid) || individual.has(uid)) return null;
    const a =
      by.get(uid) ??
      by.set(uid, { names: [], place: null, placeD: "", cats: new Set(), lic: [], insp: [], comp: [] }).get(uid)!;
    a.names.push({ name: t(r.name, 120), dba: t(r.dba, 120), d });
    const c = category(r.cat);
    if (c) a.cats.add(c);
    // The address of the newest record that has one.
    if ((addressOf(r) || bbl10(r.bbl)) && d >= a.placeD) {
      a.place = r;
      a.placeD = d;
    }
    return a;
  };
  for (const r of licenses) {
    const created = realDay(r.created);
    const a = acc(r, created ?? "");
    if (a) a.lic.push([t(r.nbr, 20) ?? "", category(r.cat) ?? "", t(r.status, 30) ?? "", created, realDay(r.expires)]);
  }
  for (const r of inspections) {
    const d = isoDay(r.date);
    if (!d || d < since) continue;
    const a = acc(r, d);
    if (a) a.insp.push([d, t(r.type, 60) ?? "", t(r.result, 60) ?? ""]);
  }
  for (const r of complaints) {
    const d = isoDay(r.date);
    if (!d || d < since) continue;
    const a = acc(r, d);
    if (a) a.comp.push([d, t(r.cat, 60) ?? "", t(r.complaint, 80) ?? "", t(r.result, 80) ?? "", num(r.refund)]);
  }
  const out: Business[] = [];
  for (const [id, a] of by) {
    a.names.sort((x, y) => y.d.localeCompare(x.d));
    const dba = a.names.find((n) => n.dba)?.dba ?? null;
    const legal = a.names.find((n) => n.name && companyName(n.name))?.name ?? null;
    const name = dba ?? legal;
    if (!name) continue;
    const p = a.place ?? {};
    const newest = <T extends unknown[]>(xs: T[], i: number) =>
      xs.sort((x, y) => str(y[i]).localeCompare(str(x[i]))).slice(0, PER_BUSINESS);
    out.push({
      id,
      name,
      ...(legal && legal !== name ? { legal } : {}),
      what: [...a.cats].sort().join(", ") || null,
      address: addressOf(p),
      boro: boroOf(p.boro),
      zip: t(p.zip, 5),
      bbl: bbl10(p.bbl),
      ...(!bbl10(p.bbl) && bin7(p.bin) ? { bin: bin7(p.bin)! } : {}),
      lon: coord(p.lon, -74.3, -73.6),
      lat: coord(p.lat, 40.4, 41.0),
      ...(a.lic.length ? { licenses: newest(a.lic, 3) } : {}),
      ...(a.insp.length ? { dcwp_inspections: newest(a.insp, 0) } : {}),
      ...(a.comp.length ? { complaints: newest(a.comp, 0) } : {}),
    });
  }
  return out;
}

/** Marks the same business in both agencies: on one lot, with names that agree. Returns pairs linked. */
export function linkSame(food: Business[], dcwp: Business[]) {
  const onLot = new Map<string, Business[]>();
  for (const b of food) if (b.bbl) (onLot.get(b.bbl) ?? onLot.set(b.bbl, []).get(b.bbl)!).push(b);
  let n = 0;
  for (const d of dcwp) {
    if (!d.bbl) continue;
    for (const f of onLot.get(d.bbl) ?? []) {
      if (!sameName(f.name, d.name) && !(d.legal && sameName(f.name, d.legal))) continue;
      (f.same ??= []).push(d.id);
      (d.same ??= []).push(f.id);
      n++;
    }
  }
  return n;
}

/** The search row: [id, name, "address, borough", tag, lon, lat], the place left off when there is none. */
export function nameEntry(b: Business, actions: string[]): NameEntry {
  const sub = [b.address, b.boro].filter(Boolean).join(", ");
  const tag = b.inspections ? foodTag(b.inspections, actions) : (b.licenses?.[0]?.[1] ?? b.what?.split(", ")[0] ?? "");
  const r5 = (x: number) => Math.round(x * 1e5) / 1e5;
  return b.lon != null && b.lat != null ? [b.id, b.name, sub, tag, r5(b.lon), r5(b.lat)] : [b.id, b.name, sub, tag];
}

/** Names files: key -> rows, each sorted by name. */
export function nameFiles(entries: NameEntry[]) {
  const files = new Map<string, NameEntry[]>();
  for (const e of entries) for (const k of nameKeys(e[1])) (files.get(k) ?? files.set(k, []).get(k)!).push(e);
  for (const list of files.values()) list.sort((a, b) => a[1].localeCompare(b[1]));
  return files;
}

/**
 * DCWP businesses by license category, for the dots an answer draws (ADR 0030): each business with
 * a place on the map, once in each category it holds, active when a license of that category is.
 * Categories, most businesses first.
 */
/**
 * A license category without the city's numeric code: "Newsstand - 024" is "Newsstand", so one
 * business isn't listed under both (QA-202).
 */
export const category = (v: unknown) => t(v, 60)?.replace(/\s*-\s*\d{2,4}$/, "") || null;
/** A date, or none for the city's placeholders (Dec 31, 1900 and the like), which are no date at all (QA-202). */
export const realDay = (v: unknown) => {
  const d = isoDay(v);
  return d && d >= "1901-01-01" ? d : null;
};

export function kindFiles(d: readonly Business[]) {
  const by = new Map<string, { label: string; rows: KindRow[] }>();
  for (const b of d) {
    if (b.lon == null || b.lat == null || !b.what) continue;
    const address = b.address ? `${b.address}${b.boro ? `, ${b.boro}` : ""}` : "";
    for (const label of new Set(b.what.split(", "))) {
      const key = kindSlug(label);
      const active = (b.licenses ?? []).some((l) => l[1] === label && /^active$/i.test(l[2])) ? 1 : 0;
      (by.get(key) ?? by.set(key, { label, rows: [] }).get(key)!).rows.push([b.id, b.name, address, b.lon, b.lat, active]);
    }
  }
  const kinds: KindEntry[] = [...by].map(([key, k]) => [key, k.label, k.rows.length, k.rows.filter((r) => r[5]).length]);
  kinds.sort((a, b) => b[2] - a[2] || a[0].localeCompare(b[0]));
  for (const k of by.values()) k.rows.sort((a, b) => a[1].localeCompare(b[1]));
  return { kinds, files: new Map([...by].map(([key, k]) => [key, k.rows])) };
}

/** A DCWP license DCWP lists as in force. */
const activeLicense = (b: Business) => (b.licenses ?? []).some((l) => /^active$/i.test(l[2]));

/**
 * The tax lot a business's building page lists it on: its own lot, a condo unit's building (`fold`),
 * or, with no lot named, its BIN's lot (`bins`). Null when none of those place it.
 */
export function lotOf(b: Business, fold?: (unit: string) => string | undefined, bins?: Map<string, string>): string | null {
  const own = b.bbl ?? (b.bin ? (bins?.get(b.bin) ?? null) : null);
  return own ? (fold?.(own) ?? own) : null;
}

/**
 * The lots files (one per tax block, ADR 0024): the businesses on each lot, for its building page.
 * Every restaurant DOHMH lists, with its inspections cut to what the page's grade and serious
 * findings read (critical codes only); DCWP businesses only while a license is active, and never
 * one that is a restaurant on the same lot under the same name (`same`), which the restaurant shows.
 */
export function lotFiles(
  food: Business[],
  dcwp: Business[],
  actions: string[],
  violations: Record<string, [string, boolean]>,
  lot: (b: Business) => string | null,
) {
  const crit = (c: string) => violations[c]?.[1] === true;
  const by = new Map<string, LotBusiness[]>();
  const add = (bbl: string, row: LotBusiness) => (by.get(bbl) ?? by.set(bbl, []).get(bbl)!).push(row);
  const foodIds = new Set(food.map((b) => b.id));
  for (const b of food) {
    const at = lot(b);
    if (!at) continue;
    const ins = (b.inspections ?? []).map(
      (i): FoodInspection => [i[0], /initial/i.test(i[1]) ? "Initial" : "", i[2], i[3], i[4], i[5].filter(crit)],
    );
    add(at, [b.id, b.name, b.what ?? "", foodTag(b.inspections ?? [], actions), ins]);
  }
  for (const b of dcwp) {
    const at = lot(b);
    if (!at || !activeLicense(b) || b.same?.some((x) => foodIds.has(x))) continue;
    add(at, [b.id, b.name, b.licenses?.find((l) => /^active$/i.test(l[2]))?.[1] ?? b.what?.split(", ")[0] ?? "", "", null]);
  }
  const files = new Map<string, LotFile>();
  for (const [bbl, rows] of by) {
    rows.sort((a, b) => Number(a[4] === null) - Number(b[4] === null) || a[1].localeCompare(b[1]));
    const block = bbl.slice(0, 6);
    (files.get(block) ?? files.set(block, { v: 1, lots: {} }).get(block)!).lots[bbl] = rows;
  }
  return files;
}

/** Business pages to a sitemap file (a sitemap holds at most 50,000 URLs; buildings use the same). */
const SITEMAP_SHARD = 45_000;

/** Every published file (path under pub/ -> JSON or a sitemap list) and the index, from the built businesses. */
export function businessFiles(
  f: ReturnType<typeof foodBusinesses>,
  d: Business[],
  linked: number,
  stamp: Record<string, string>,
  lot: (b: Business) => string | null = (b) => b.bbl,
) {
  const all = [...f.list, ...d];
  const base = `businesses/${hash8(JSON.stringify(stamp) + all.length)}/`;
  const files = new Map<string, string>();
  const shards = new Map<string, Record<string, Business>>();
  for (const b of all)
    (shards.get(businessShard(b.id)) ?? shards.set(businessShard(b.id), {}).get(businessShard(b.id))!)[b.id] = b;
  for (const [k, v] of shards) files.set(`${base}detail/${k}.json`, JSON.stringify(v));
  const names = nameFiles(all.map((b) => nameEntry(b, f.actions)));
  let biggest = 0;
  for (const [k, list] of names) {
    const body = JSON.stringify(list);
    biggest = Math.max(biggest, body.length);
    files.set(`${base}names/${k}.json`, body);
  }
  const index: BusinessIndex = {
    v: 1,
    as_of: stamp,
    violations: f.violations,
    actions: f.actions,
    totals: { food: f.list.length, dcwp: d.length, linked },
  };
  const kinds = kindFiles(d);
  for (const [k, rows] of kinds.files) files.set(`${base}kinds/${k}.json`, JSON.stringify(rows));
  index.kinds = kinds.kinds;
  const lots = lotFiles(f.list, d, f.actions, f.violations, lot);
  for (const [k, v] of lots) files.set(`${base}lots/${k}.json`, JSON.stringify(v));
  files.set(`${base}index.json`, JSON.stringify(index));
  // Sitemap shards for the /biz pages, as buildings writes them for /b (crawl.server.ts): ids, one a
  // line, at most SITEMAP_SHARD to a file, listed in sitemap/index.json. Restaurants only: DCWP
  // license pages are noindex, and a shard of nothing but license ids becomes an empty sitemap.
  const ids = f.list.map((b) => b.id).sort();
  const sitemap: string[] = [];
  for (let i = 0; i < ids.length; i += SITEMAP_SHARD) {
    const name = `${sitemap.length + 1}.txt`;
    sitemap.push(name);
    files.set(`${base}sitemap/${name}`, ids.slice(i, i + SITEMAP_SHARD).join("\n") + "\n");
  }
  files.set(`${base}sitemap/index.json`, JSON.stringify({ v: 1, shards: sitemap, lots: ids.length }));
  return { files, index, base, names, shards, biggest, all, lots };
}

export async function buildBusinesses() {
  const since = `${new Date().getUTCFullYear() - DCWP_YEARS}-01-01`;
  // Every row, new restaurants not yet inspected (dated 1900-01-01) too: they are on the street, so
  // their names are searched and their buildings list them.
  const food = await pull(FOOD, FOOD_WANT, (c) => `${c.camis} IS NOT NULL`);
  // Every license that isn't a person's: the city renamed the business type once (from "Business"),
  // and an equality on the old word pulled nothing, so every business read as unlicensed (QA-195).
  const lic = await pull(LICENSES, LICENSE_WANT, () => "license_type != 'Individual'");
  if (!lic.rows.length) throw new Error(`businesses: ${LICENSES} returned no business licenses; check its license_type values before publishing`);
  const indiv = await pull(LICENSES, { uid: ["business_unique_id"] }, () => "license_type = 'Individual'");
  const insp = await pull(DCWP_INSPECTIONS, DCWP_INSP_WANT, (c) => `${c.date} >= '${since}'`);
  const comp = await pull(COMPLAINTS, COMPLAINT_WANT, (c) => `${c.date} >= '${since}'`);

  const f = foodBusinesses(food.rows);
  const individual = new Set(indiv.rows.map((r) => str(r.uid).trim()));
  const d = dcwpBusinesses(lic.rows, insp.rows, comp.rows, individual, since);
  const linked = linkSame(f.list, d);

  const store = openStore();
  const stamp = { [FOOD]: food.stamp, [LICENSES]: lic.stamp, [DCWP_INSPECTIONS]: insp.stamp, [COMPLAINTS]: comp.stamp };
  // Condo units to their building's lot and BINs to lots, when the lot lookups are on hand.
  const refs = (await Bun.file(refPath("pluto_bbl")).exists()) ? await Promise.all([condoMap(), binMap()]) : null;
  if (!refs) log("businesses: no lot lookups (bun pipeline points:refs); condo units and BIN-only businesses stay off building pages");
  const out = businessFiles(f, d, linked, stamp, refs ? (b) => lotOf(b, refs[0], refs[1]) : undefined);
  // About 12,000 files since the per-lot lists (lots/): one put at a time outlasted sets.yml's 60
  // minutes on CI, so they go up 32 at a time.
  await pool([...out.files], ([path, body]) => store.put(`${PUB}${path}`, body, path.endsWith(".txt") ? "text/plain" : "application/json"));
  const { index, base, names, shards, biggest } = out;
  const v = await publishDataset(store, {
    dataset: "businesses",
    refreshed_at: new Date().toISOString(),
    source_updated_at: stamp,
    watermark: null,
    inputs: {},
    years: {},
    breaks: {},
    cubes: {},
    files: { index: `${base}index.json`, names: `${base}names/`, detail: `${base}detail/`, kinds: `${base}kinds/`, sitemap: `${base}sitemap/`, lots: `${base}lots/` },
    headline: index.totals,
    changes: {
      kind: "publish",
      summary: `${out.all.length.toLocaleString("en-US")} businesses searchable by name: ${f.list.length.toLocaleString("en-US")} restaurants, ${d.length.toLocaleString("en-US")} DCWP businesses`,
    },
  });
  log(
    `businesses: ${f.list.length} restaurants, ${d.length} DCWP businesses, ${linked} linked; ${names.size} names files (largest ${(biggest / 1024).toFixed(0)} KB), ${shards.size} detail files, ${index.kinds?.length ?? 0} kinds files, ${out.lots.size} lots files; ${v}`,
  );
}
