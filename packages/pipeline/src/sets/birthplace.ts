// Where New Yorkers born abroad were born: ACS table B05006 from the Census Data API, with labels.
// Reads 2020-2024 5-year (by 2020 tract rolled up to NTA), 2015-2019 5-year (2010 tracts crosswalked
// by land share), and 2005+ 1-year city/borough series.
import { config, paths } from "../config";
import { censusApiJson, censusApiKey, censusNum, loadTractRelationship, ntaOfTracts, NYC_COUNTIES } from "../io/census";
import { log } from "../log";
import { openStore, publishSet, putHashed, readGeoIds } from "../publish/publish";

export const TABLE = "B05006";
/** The city as a Census place (state 36, place 51000). */
export const NYC_PLACE = "3651000";
export const BIRTH_YEAR = 2024;
export const BIRTH_THEN = 2019;
export const BIRTH_FIRST_1YR = 2005;

const REGION_RE =
  /^(Europe|Asia|Africa|Oceania|Americas|Latin America|Northern America|Caribbean|Central America|South America|(Northern|Western|Southern|Eastern|Middle|South Central|South Eastern|Central) (Europe|Asia|Africa)|Australia and New Zealand Subregion|Melanesia|Micronesia|Polynesia)$/i;
const SPLIT_RE = /^China$/;
const OTHER_RE = /^Other\b|\bn\.e\.c\.?/i;
const LINE_RE = new RegExp(`^${TABLE}_(\\d{3})E$`);

export interface Line { line: string; kind: "total" | "country" | "other"; key: string; name: string; region: string }
export type Labels = Record<string, { label: string }>;
export type EM = [number | null, number | null];
export type Read = Map<string, EM>;
export type Cell = string | null;
export type Rows = Cell[][];
export interface PlaceRow { pop: EM; fb: EM; c: Record<string, EM> }

/** "Estimate!!Total:!!Asia:!!Eastern Asia:!!China:" -> ["Asia", "Eastern Asia", "China"]; null when no total. */
export function pathOf(label: string): string[] | null {
  const parts = label.split("!!").map((p) => p.replace(/:$/, "").trim());
  const t = parts.findIndex((p) => /^Total$/i.test(p));
  return t < 0 ? null : parts.slice(t + 1);
}

/** "Bosnia and Herzegovina" -> "bosnia-and-herzegovina"; brackets and accents dropped. */
export const countryKey = (name: string) =>
  name.replace(/\([^)]*\)/g, "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const cleanName = (name: string) =>
  name.replace(/\s*\([^)]*\)/g, "").replace(/^China, excluding Hong Kong and Taiwan$/, "China").trim();

/** Which lines of B05006 to read: total, each country's own line, and each region's remainder. */
export function linesOf(labels: Labels): Line[] {
  const all = Object.entries(labels).flatMap(([v, { label }]) => {
    const line = LINE_RE.exec(v)?.[1];
    const p = pathOf(label);
    return line !== undefined && p ? [{ line, p }] : [];
  });
  const hasParts = (p: string[], i: number) => all.some((x) => x.p.length > i + 1 && x.p[i] === p[i]);
  return all
    .flatMap(({ line, p }): Line[] => {
      if (!p.length) return [{ line, kind: "total", key: "total", name: "Total", region: "" }];
      const i0 = p.findIndex((x) => !REGION_RE.test(x));
      if (i0 < 0) return [];
      const i = SPLIT_RE.test(cleanName(p[i0] ?? "")) && (p.length > i0 + 1 || hasParts(p, i0)) ? i0 + 1 : i0;
      if (i !== p.length - 1) return [];
      const region = p[0] === "Americas" ? (p[1] ?? "Americas") : (p[0] ?? "");
      const name = cleanName(p[i] ?? "");
      if (OTHER_RE.test(name)) return [{ line, kind: "other", key: `other-${countryKey(p[i - 1] ?? region)}`, name, region }];
      return [{ line, kind: "country", key: countryKey(name), name, region }];
    })
    .sort((a, b) => a.line.localeCompare(b.line));
}

function geoIdOf(head: Cell[]): (r: Cell[]) => string {
  const st = head.indexOf("state"), co = head.indexOf("county"), tr = head.indexOf("tract"), pl = head.indexOf("place");
  if (st < 0 || (co < 0 && pl < 0)) throw new Error(`${TABLE}: no state, county or place column`);
  const cell = (r: Cell[], i: number) => r[i] ?? "";
  if (pl >= 0) return (r) => cell(r, st) + cell(r, pl);
  if (tr >= 0) return (r) => cell(r, st) + cell(r, co) + cell(r, tr);
  return (r) => cell(r, st) + cell(r, co);
}

/** Sum estimates; the margin is the root of the summed squares (the Bureau's approximation). */
export function addEM(parts: EM[]): EM {
  let e: number | null = 0, m2: number | null = 0;
  for (const [pe, pm] of parts) {
    e = e === null || pe === null ? null : e + pe;
    m2 = m2 === null || pm === null ? null : m2 + pm ** 2;
  }
  return [e, m2 === null ? null : Math.round(Math.sqrt(m2))];
}

/** A Data API answer (header row, then rows) to geo id -> line key -> [E, M]. */
export function parseApi(json: Rows, lines: Line[]): Map<string, Read> {
  const [head = [], ...rows] = json;
  const idOf = geoIdOf(head);
  const cols = lines.map((l) => ({ key: l.key, e: head.indexOf(`${TABLE}_${l.line}E`), m: head.indexOf(`${TABLE}_${l.line}M`) }));
  const miss = cols.find((c) => c.e < 0);
  if (miss) throw new Error(`${TABLE}: no column for ${miss.key}`);
  const out = new Map<string, Read>();
  for (const r of rows) {
    const read: Read = new Map();
    for (const c of cols) {
      const v: EM = [censusNum(r[c.e]), c.m >= 0 ? censusNum(r[c.m]) : null];
      const prev = read.get(c.key);
      read.set(c.key, prev ? addEM([prev, v]) : v);
    }
    out.set(idOf(r), read);
  }
  return out;
}

/** Population (B01003) per geography from a Data API answer. */
export function parsePop(json: Rows): Map<string, EM> {
  const [head = [], ...rows] = json;
  const idOf = geoIdOf(head);
  const e = head.indexOf("B01003_001E"), m = head.indexOf("B01003_001M");
  return new Map(rows.map((r): [string, EM] => [idOf(r), [censusNum(r[e]), m >= 0 ? censusNum(r[m]) : null]]));
}

/** Sum reads into parents (tracts into NTAs, counties into the city), each weighted. */
export function rollUp(rows: Map<string, Read>, parentOf: (id: string) => [string, number][] | undefined): Map<string, Read> {
  type Acc = { e: number; m2: number; nullE: boolean; nullM: boolean };
  const acc = new Map<string, Map<string, Acc>>();
  for (const [id, read] of rows)
    for (const [p, w] of parentOf(id) ?? []) {
      const a = acc.get(p) ?? acc.set(p, new Map()).get(p)!;
      for (const [k, [e, m]] of read) {
        const x = a.get(k) ?? { e: 0, m2: 0, nullE: false, nullM: false };
        if (e === null) x.nullE = true; else x.e += e * w;
        if (m === null) x.nullM = true; else x.m2 += (m * w) ** 2;
        a.set(k, x);
      }
    }
  return new Map(
    [...acc].map(([p, a]) => [
      p,
      new Map([...a].map(([k, x]): [string, EM] => [k, [x.nullE ? null : Math.round(x.e), x.nullM ? null : Math.round(Math.sqrt(x.m2))]])),
    ]),
  );
}

/** How far the countries and remainders fall short of (or over) the total, as a share of it. */
export function closure(read: Read, lines: Line[]): number {
  const total = read.get("total")?.[0] ?? 0;
  if (total <= 0) return 0;
  const keys = new Set(lines.filter((l) => l.kind !== "total").map((l) => l.key));
  return Math.abs([...keys].reduce((a, k) => a + (read.get(k)?.[0] ?? 0), 0) - total) / total;
}

export function placeRow(read: Read | undefined, pop: EM | undefined, index: Map<string, number>): PlaceRow | undefined {
  if (!read) return undefined;
  const c: Record<string, EM> = {};
  for (const [k, v] of read) {
    const i = index.get(k);
    if (i !== undefined && v[0] !== null && v[0] > 0) c[i] = v;
  }
  return { pop: pop ?? [null, null], fb: read.get("total") ?? [null, null], c };
}

export const isRows = (u: unknown): u is Rows =>
  Array.isArray(u) && u.every((r) => Array.isArray(r) && r.every((c) => c === null || typeof c === "string"));
export const isLabels = (u: unknown): u is { variables: Labels } =>
  typeof u === "object" && u !== null && "variables" in u && typeof u.variables === "object" && u.variables !== null;

interface Vintage { lines: Line[]; reads: Map<string, Read>; pops: Map<string, EM>; input: string }
type Parents = (id: string) => [string, number][] | undefined;
const wholeCity: Parents = () => [["nyc", 1]];

async function rowsAt(dir: string, name: string, url: string): Promise<Rows> {
  const u = await censusApiJson(dir, name, url);
  if (!isRows(u)) throw new Error(`${name}: not a Data API table`);
  return u;
}

function whereOf(level: "tract" | "county" | "city"): (readonly [string, string])[] {
  const counties = NYC_COUNTIES.map((c) => c.slice(2));
  if (level === "tract") return counties.map((c) => [`tract-${c}`, `for=tract:*&in=state:36%20county:${c}`] as const);
  if (level === "city") return [["city", `for=place:${NYC_PLACE.slice(2)}&in=state:36`]];
  return [["county", `for=county:${counties.join(",")}&in=state:36`]];
}

async function vintage(year: number, survey: "acs5" | "acs1", level: "tract" | "county" | "city"): Promise<Vintage> {
  const k = `key=${encodeURIComponent(censusApiKey())}`;
  const dir = paths.raw("acs", String(year), survey);
  const base = `${config.census.api}/${year}/acs/${survey}`;
  const meta = await censusApiJson(dir, `${TABLE.toLowerCase()}-labels.json`, `${base}/groups/${TABLE}.json?${k}`);
  if (!isLabels(meta)) throw new Error(`${TABLE} ${year}: no labels`);
  const lines = linesOf(meta.variables);
  if (!lines.some((l) => l.kind === "total") || lines.filter((l) => l.kind === "country").length < 40)
    throw new Error(`${TABLE} ${year}: only ${lines.length} lines read from the labels`);
  const reads = new Map<string, Read>(), pops = new Map<string, EM>();
  for (const [name, w] of whereOf(level)) {
    for (const [id, r] of parseApi(await rowsAt(dir, `${TABLE.toLowerCase()}-${name}.json`, `${base}?get=group(${TABLE})&${w}&${k}`), lines))
      reads.set(id, r);
    for (const [id, v] of parsePop(await rowsAt(dir, `b01003-${name}.json`, `${base}?get=B01003_001E,B01003_001M&${w}&${k}`)))
      pops.set(id, v);
  }
  return { lines, reads, pops, input: dir.replace(paths.raw(), "raw") };
}

function rollPop(pops: Map<string, EM>, parentOf: Parents): Map<string, EM> {
  const wrap = new Map([...pops].map(([k, v]): [string, Read] => [k, new Map([["pop", v]])]));
  return new Map([...rollUp(wrap, parentOf)].map(([k, r]): [string, EM] => [k, r.get("pop") ?? [null, null]]));
}

function rowsOf(reads: Map<string, Read>, pops: Map<string, EM>, index: Map<string, number>): Record<string, PlaceRow> {
  return Object.fromEntries([...reads.keys()].sort().flatMap((k) => { const r = placeRow(reads.get(k), pops.get(k), index); return r ? [[k, r]] : []; }));
}

const sharedIndex = (index: Map<string, number>, v: Vintage) => new Map([...index].filter(([k]) => v.lines.some((l) => l.key === k)));

async function ntaOf2010(tractIds: Set<string>, ntaOf: Map<string, string>): Promise<Parents> {
  const { rel } = await loadTractRelationship();
  const up = new Map<string, Map<string, number>>();
  for (const [t20, parts] of rel) {
    const n = tractIds.has(t20) ? ntaOf.get(t20) : undefined;
    if (n === undefined) continue;
    for (const [t10, w] of parts) {
      const m = up.get(t10) ?? up.set(t10, new Map()).get(t10)!;
      m.set(n, (m.get(n) ?? 0) + w);
    }
  }
  return (id) => { const m = up.get(id); return m ? [...m] : undefined; };
}

async function readEarlier(index: Map<string, number>, tractIds: Set<string>, ntaOf: Map<string, string>) {
  try {
    const t = await vintage(BIRTH_THEN, "acs5", "tract");
    const tc = await vintage(BIRTH_THEN, "acs5", "county");
    const up = await ntaOf2010(tractIds, ntaOf);
    const idx = sharedIndex(index, t);
    const tn = rollUp(t.reads, up);
    log(`birthplace: ${BIRTH_THEN} 5-year on ${tn.size} NTAs`);
    return {
      set: {
        vintage: `${BIRTH_THEN} 5-year`,
        years: `${BIRTH_THEN - 4}–${BIRTH_THEN}`,
        nta: rowsOf(tn, rollPop(t.pops, up), idx),
        borough: rowsOf(tc.reads, tc.pops, idx),
        city: { nyc: placeRow(rollUp(tc.reads, wholeCity).get("nyc"), rollPop(tc.pops, wholeCity).get("nyc"), idx) },
      },
      input: t.input,
    };
  } catch (e) {
    log(`birthplace: no ${BIRTH_THEN} vintage (${String(e)}); publishing without change`);
    return undefined;
  }
}

async function readSeries(index: Map<string, number>) {
  const out: { year: number; borough: Record<string, PlaceRow>; city: PlaceRow }[] = [];
  for (let y = BIRTH_FIRST_1YR; y <= BIRTH_YEAR; y++) {
    if (y === 2020) continue;
    try {
      const v = await vintage(y, "acs1", "county");
      const cv = await vintage(y, "acs1", "city");
      const idx = sharedIndex(index, cv);
      const city = placeRow(cv.reads.get(NYC_PLACE), cv.pops.get(NYC_PLACE), idx);
      if (city?.fb[0] == null) throw new Error("no city total");
      out.push({ year: y, borough: rowsOf(v.reads, v.pops, idx), city });
    } catch (e) {
      log(`birthplace: no ${y} 1-year (${String(e)})`);
    }
  }
  return out;
}

function countriesOf(now: Vintage, cityNow: Read) {
  const gap = closure(cityNow, now.lines);
  if (gap > 0.002)
    throw new Error(`${TABLE}: countries and remainders miss the city's total by ${(gap * 100).toFixed(2)}%; a region read as a country?`);
  const fb = cityNow.get("total")?.[0] ?? 0;
  if (fb < 2_500_000 || fb > 3_700_000)
    throw new Error(`${TABLE}: ${fb} New Yorkers born abroad is outside 2.5M–3.7M; wrong table?`);
  const byKey = new Map<string, Line>();
  for (const l of now.lines) if (l.kind !== "total" && !byKey.has(l.key)) byKey.set(l.key, l);
  const list = [...byKey.values()]
    .map((l) => ({ key: l.key, name: l.name, region: l.region, other: l.kind === "other", n: cityNow.get(l.key)?.[0] ?? 0 }))
    .sort((a, b) => Number(a.other) - Number(b.other) || b.n - a.n);
  return { fb, list };
}

export async function buildBirthplace() {
  const store = openStore();
  const tractIds = new Set(await readGeoIds(store, "tract-2020"));
  const now = await vintage(BIRTH_YEAR, "acs5", "tract");
  const nowCounty = await vintage(BIRTH_YEAR, "acs5", "county");
  const ntaOf = await ntaOfTracts();
  const toNta: Parents = (id) => { const n = tractIds.has(id) ? ntaOf.get(id) : undefined; return n === undefined ? undefined : [[n, 1]]; };
  const cityNow = rollUp(nowCounty.reads, wholeCity).get("nyc") ?? new Map<string, EM>();
  const { fb, list: countries } = countriesOf(now, cityNow);
  const index = new Map(countries.map((c, i) => [c.key, i]));
  const cityPop = rollPop(nowCounty.pops, wholeCity).get("nyc");
  const earlier = await readEarlier(index, tractIds, ntaOf);
  const series = await readSeries(index);
  const set = {
    name: `American Community Survey ${BIRTH_YEAR - 4}–${BIRTH_YEAR} 5-year estimates, ${TABLE}`,
    vintage: `${BIRTH_YEAR} 5-year`,
    years: `${BIRTH_YEAR - 4}–${BIRTH_YEAR}`,
    countries: countries.map(({ key, name, region, other }) => ({ key, name, region, ...(other ? { other } : {}) })),
    nta: rowsOf(rollUp(now.reads, toNta), rollPop(now.pops, toNta), index),
    borough: rowsOf(nowCounty.reads, nowCounty.pops, index),
    city: { nyc: placeRow(cityNow, cityPop, index) },
    ...(earlier ? { earlier: earlier.set } : {}),
    series,
  };
  const setRel = await putHashed(store, "sets", "birthplace", "json", JSON.stringify(set));
  const named = countries.filter((c) => !c.other);
  log(`birthplace: ${fb.toLocaleString("en-US")} New Yorkers born abroad, ${countries.length} countries and remainders, ${Object.keys(set.nta).length} NTAs, ${series.length} 1-year vintages`);
  log(`birthplace: top ten ${named.slice(0, 10).map((c) => `${c.name} ${c.n.toLocaleString("en-US")}`).join(", ")}`);
  const v = await publishSet(store, {
    dataset: "birthplace",
    source_updated_at: { birthplace: set.vintage },
    inputs: { now: now.input, counties: nowCounty.input, ...(earlier ? { earlier: earlier.input } : {}) },
    files: { set: setRel },
    headline: { vintage: set.vintage, foreign_born: fb, population: cityPop?.[0] ?? null, countries: named.length, ntas: Object.keys(set.nta).length },
    changes: { kind: "publish", summary: `Where New Yorkers born abroad were born (ACS ${set.vintage}), by neighborhood` },
  });
  log(`birthplace: ${v}`);
}
