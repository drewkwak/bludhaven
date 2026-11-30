// Denominators: people and homes per place, from the Census Bureau's American Community Survey
// 5-year estimates, so a count (complaints, fires, permits) can become a rate per 1,000 residents
// or per 1,000 homes. Read from the keyless table-based summary files, one pipe-delimited file per
// table, each row a geography with an estimate (E) and a 90% margin of error (M) per line of the table.
//   B01003 total population · B25002 occupancy (housing units, occupied, vacant) · B25003 tenure (owner, renter)
//   B19001 households by income bracket · B19013 median household income (ADR 0021: a median does not
//   sum, so NTAs and the city interpolate one from summed brackets; both are capped)
//   B03002 Hispanic or Latino origin by race (who lives there, for a place's "People here")
// Tracts and ZCTAs come straight from the files; NTAs are sums of their tracts (2020 tracts nest in
// 2020 NTAs), boroughs are the five counties, and the city is their sum. A sum's margin of error is the
// root of the summed squares, the Census Bureau's approximation for aggregated estimates.
import { mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { config, paths } from "../config";
import { Duck, q } from "../duck";
import { log } from "../log";
import { openStore, publishDataset, putHashed, PUB } from "../publish/publish";
import { QUALITY_VERSION, type AcsIncome, type AcsJobs } from "@bludhaven/schema";

export const ACS_YEAR = 2024;
const BASE = `${config.census.summaryFiles}/${ACS_YEAR}/table-based-SF/data/5YRData`;

/** Each published field: [table, line]. Order is the order of the arrays in the set file. */
export const ACS_FIELDS = [
  ["population", "B01003", 1],
  ["housing_units", "B25002", 1],
  ["occupied", "B25002", 2],
  ["vacant", "B25002", 3],
  ["owner_occupied", "B25003", 2],
  ["renter_occupied", "B25003", 3],
  ["households", "B19001", 1],
  ["median_household_income", "B19013", 1],
  // B03002 Hispanic or Latino origin by race: Hispanic of any race (line 12), then each race alone and
  // not Hispanic (lines 3 to 9). The eight sum to the population.
  ["hispanic", "B03002", 12],
  ["nh_white", "B03002", 3],
  ["nh_black", "B03002", 4],
  ["nh_asian", "B03002", 6],
  ["nh_aian", "B03002", 5],
  ["nh_nhpi", "B03002", 7],
  ["nh_other", "B03002", 8],
  ["nh_two_or_more", "B03002", 9],
] as const;
export type AcsField = (typeof ACS_FIELDS)[number][0];
const TABLES = [...new Set(ACS_FIELDS.map((f) => f[1]))];
const MEDIAN = ACS_FIELDS.findIndex((f) => f[0] === "median_household_income");

/** Lower bounds of B19001's brackets (lines 2 to 17); the last is "$200,000 or more". */
export const INCOME_BRACKETS = [0, 10000, 15000, 20000, 25000, 30000, 35000, 40000, 45000, 50000, 60000, 75000, 100000, 125000, 150000, 200000];
/** B19013 publishes this for "$250,000 or more". */
export const INCOME_TOPCODE = 250001;
/** The earlier 5-year vintage for change (2015–2019: no years shared with 2020–2024), and CPI-U annual averages. */
export const INCOME_THEN = 2019;
export const CPI_U: Record<number, number> = { 2019: 255.657, 2024: 313.689 };

/**
 * The median of grouped counts: linear within the bracket holding the middle household. A median in the
 * open top bracket returns that bracket's lower bound (read "this or more"); no households, null.
 */
export function bracketMedian(counts: (number | null)[], bounds = INCOME_BRACKETS, openTop: "bound" | "null" = "bound") {
  const n = counts.reduce<number>((a, c) => a + (c ?? 0), 0);
  if (!(n > 0)) return null;
  const half = n / 2;
  let cum = 0;
  for (let i = 0; i < bounds.length; i++) {
    const c = counts[i] ?? 0;
    if (cum + c >= half && c > 0) {
      if (i === bounds.length - 1) return openTop === "null" ? null : bounds[i]!;
      return Math.round(bounds[i]! + ((half - cum) / c) * (bounds[i + 1]! - bounds[i]!));
    }
    cum += c;
  }
  return openTop === "null" ? null : bounds[bounds.length - 1]!;
}

/** Sum bracket rows (one count per bracket) into parents. */
export function sumBrackets(rows: Map<string, number[]>, parentOf: (k: string) => string | null | undefined) {
  const out = new Map<string, number[]>();
  for (const [k, v] of rows) {
    const p = parentOf(k);
    if (!p) continue;
    const a = out.get(p) ?? INCOME_BRACKETS.map(() => 0);
    v.forEach((x, i) => (a[i]! += x));
    out.set(p, a);
  }
  return out;
}

/** Parse a Census Data API table (header row, then rows) into key -> bracket counts, keyed like parseAcsTable. */
export function parseApiBrackets(json: string[][], level: "tract" | "county") {
  const [head, ...rows] = json;
  const cols = INCOME_BRACKETS.map((_, i) => head!.indexOf(`B19001_${String(i + 2).padStart(3, "0")}E`));
  if (cols.some((c) => c < 0)) throw new Error("B19001: missing bracket columns");
  const st = head!.indexOf("state"), co = head!.indexOf("county"), tr = head!.indexOf("tract");
  const out = new Map<string, number[]>();
  for (const r of rows) {
    const id = level === "tract" ? `${r[st]}${r[co]}${r[tr]}` : `${r[st]}${r[co]}`;
    out.set(id, cols.map((c) => Math.max(0, Number(r[c]) || 0)));
  }
  return out;
}

/**
 * The 2020-from-2010 tract relationship file, NYC rows only: 2020 tract -> [2010 tract, share of the 2010
 * tract's land inside it]. Columns are found by name; the file is pipe-delimited.
 */
export function parseTractRelationship(text: string) {
  const rows = text.split("\n");
  const head = rows[0]!.replace(/^\uFEFF/, "").trim().split("|");
  const col = (n: string) => { const i = head.indexOf(n); if (i < 0) throw new Error(`relationship file: no ${n}`); return i; };
  const t20 = col("GEOID_TRACT_20"), t10 = col("GEOID_TRACT_10"), land10 = col("AREALAND_TRACT_10"), part = col("AREALAND_PART");
  const out = new Map<string, [string, number][]>();
  for (let i = 1; i < rows.length; i++) {
    const f = rows[i]!.trim().split("|");
    const a = f[t20], b = f[t10];
    if (!a || !b || !NYC_COUNTIES.includes(a.slice(0, 5))) continue;
    const l = Number(f[land10]), p = Number(f[part]);
    if (!(l > 0) || !(p > 0)) continue;
    (out.get(a) ?? out.set(a, []).get(a)!).push([b, p / l]);
  }
  return out;
}

/** Carry older-tract bracket counts onto 2020 tracts by land share. */
export function crosswalkBrackets(old: Map<string, number[]>, rel: Map<string, [string, number][]>) {
  const out = new Map<string, number[]>();
  for (const [t20, parts] of rel) {
    const a = INCOME_BRACKETS.map(() => 0);
    let any = false;
    for (const [t10, w] of parts) {
      const v = old.get(t10);
      if (!v) continue;
      any = true;
      v.forEach((x, i) => (a[i]! += x * w));
    }
    if (any) out.set(t20, a);
  }
  return out;
}

/** The five boroughs' counties: Bronx, Kings, New York, Queens, Richmond. */
export const NYC_COUNTIES = ["36005", "36047", "36061", "36081", "36085"];

/** Estimate and margin, or null where the Bureau publishes an annotation (negative sentinel) instead. */
export type Est = [number | null, number | null];

const num = (s: string | undefined) => {
  if (s === undefined || s === "") return null;
  const v = Number(s);
  return Number.isFinite(v) && v >= 0 ? v : null;
};

/**
 * Parse one table file, keeping the NYC tracts, ZCTAs and counties, as geo key -> [E, M] per line.
 * Keys: "tract:<11-digit GEOID>", "zip:<5-digit ZCTA>", "county:<5-digit FIPS>".
 * keepZip decides which ZCTAs to keep (the city's ZIP layer).
 */
export function parseAcsTable(text: string, table: string, lines: number[], keepZip: (z: string) => boolean) {
  const out = new Map<string, Est[]>();
  const rows = text.split("\n");
  const head = rows[0]!.trim().split("|");
  const cols = lines.map((l) => {
    const n = String(l).padStart(3, "0");
    const e = head.indexOf(`${table}_E${n}`), m = head.indexOf(`${table}_M${n}`);
    if (e < 0 || m < 0) throw new Error(`${table}: no column for line ${l}`);
    return [e, m] as const;
  });
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i]!;
    let key: string | null = null;
    if (r.startsWith("1400000US36")) {
      const id = r.slice(9, 20);
      if (NYC_COUNTIES.includes(id.slice(0, 5))) key = `tract:${id}`;
    } else if (r.startsWith("860Z200US")) {
      const z = r.slice(9, 14);
      if (keepZip(z)) key = `zip:${z}`;
    } else if (r.startsWith("0500000US36")) {
      const c = r.slice(9, 14);
      if (NYC_COUNTIES.includes(c)) key = `county:${c}`;
    }
    if (!key) continue;
    const f = r.trim().split("|");
    out.set(key, cols.map(([e, m]) => [num(f[e]), num(f[m])]));
  }
  return out;
}

/** Sum estimates; the margin is the root of the summed squared margins. A missing estimate makes the sum null. */
export function sumEst(parts: Est[]): Est {
  if (!parts.length || parts.some((p) => p[0] === null)) return [null, null];
  const e = parts.reduce((a, p) => a + p[0]!, 0);
  const m = parts.some((p) => p[1] === null) ? null : Math.round(Math.sqrt(parts.reduce((a, p) => a + p[1]! ** 2, 0)));
  return [e, m];
}

/** Group rows (key -> one Est per field) into parents, summing each field. */
export function rollUp(rows: Map<string, Est[]>, parentOf: (key: string) => string | null | undefined) {
  const groups = new Map<string, Est[][]>();
  for (const [k, v] of rows) {
    const p = parentOf(k);
    if (!p) continue;
    const g = groups.get(p) ?? [];
    g.push(v);
    groups.set(p, g);
  }
  const out = new Map<string, Est[]>();
  for (const [p, g] of groups) out.set(p, g[0]!.map((_, i) => sumEst(g.map((v) => v[i]!))));
  return out;
}

/** The set file's rows: [E, M, E, M, ...] in ACS_FIELDS order. */
const flat = (v: Est[]) => v.flat();

async function download(table: string) {
  const dir = paths.raw("acs", String(ACS_YEAR));
  await mkdir(dir, { recursive: true });
  const file = `${dir}/acsdt5y${ACS_YEAR}-${table.toLowerCase()}.dat`;
  if (!(await Bun.file(file).exists())) {
    const res = await fetch(`${BASE}/acsdt5y${ACS_YEAR}-${table.toLowerCase()}.dat`);
    if (!res.ok) throw new Error(`${table}: HTTP ${res.status}`);
    const body = new Uint8Array(await res.arrayBuffer());
    await Bun.write(file, body);
    await Bun.write(`${file}.sha256`, createHash("sha256").update(body).digest("hex") + "\n");
  }
  return file;
}

async function cached(dir: string, name: string, url: string) {
  await mkdir(dir, { recursive: true });
  const file = `${dir}/${name}`;
  if (!(await Bun.file(file).exists())) {
    const res = await fetch(url, { signal: AbortSignal.timeout(300_000) });
    if (!res.ok || res.redirected) throw new Error(`${name}: HTTP ${res.status}${res.redirected ? " (redirected)" : ""}`);
    const body = new Uint8Array(await res.arrayBuffer());
    if (name.endsWith(".json")) JSON.parse(new TextDecoder().decode(body)); // never cache an error page
    await Bun.write(file, body);
    await Bun.write(`${file}.sha256`, createHash("sha256").update(body).digest("hex") + "\n");
  }
  return file;
}

/** The LODES year read for jobs (ADR 0032); LODES runs about two years behind. */
export const LODES_YEAR = 2022;

/** Splits a CSV line with no quoted commas (LODES files have none). */
const cells = (line: string) => line.split(",").map((c) => c.replace(/^"|"$/g, ""));

/**
 * All jobs (C000) per block from a LODES WAC file, summed by `group` of the 15-digit block GEOID.
 * Blocks `group` maps to undefined are dropped.
 */
export function sumJobs(wac: string, group: (block: string) => string | undefined): Map<string, number> {
  const lines = wac.split(/\r?\n/);
  const head = cells(lines[0] ?? "");
  const gi = head.indexOf("w_geocode"), ci = head.indexOf("C000");
  if (gi < 0 || ci < 0) throw new Error("LODES WAC: no w_geocode or C000 column");
  const out = new Map<string, number>();
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i]) continue;
    const r = cells(lines[i]!);
    const k = group(r[gi]!.padStart(15, "0"));
    const n = Number(r[ci]);
    if (k && Number.isFinite(n)) out.set(k, (out.get(k) ?? 0) + n);
  }
  return out;
}

/** Block GEOID -> ZCTA from LODES' own geography crosswalk. */
export function blockZcta(xwalk: string): Map<string, string> {
  const lines = xwalk.split(/\r?\n/);
  const head = cells(lines[0] ?? "");
  const bi = head.indexOf("tabblk2020"), zi = head.indexOf("zcta");
  if (bi < 0 || zi < 0) throw new Error("LODES crosswalk: no tabblk2020 or zcta column");
  const out = new Map<string, string>();
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i]) continue;
    const r = cells(lines[i]!);
    if (r[zi] && r[zi] !== "99999") out.set(r[bi]!.padStart(15, "0"), r[zi]!);
  }
  return out;
}

/** Jobs per tract, NTA and ZCTA for the city (ADR 0032). */
async function jobsFor(tractIds: Set<string>, zipIds: Set<string>, ntaOf: Map<string, string>): Promise<{ jobs: AcsJobs; inputs: Record<string, string> }> {
  const dir = paths.raw("lodes", String(LODES_YEAR));
  const gz = async (name: string, url: string) => new TextDecoder().decode(Bun.gunzipSync(await Bun.file(await cached(dir, name, url)).bytes()));
  const wacName = `ny_wac_S000_JT00_${LODES_YEAR}.csv.gz`;
  const wac = await gz(wacName, `${config.census.lodes}/ny/wac/${wacName}`);
  const xw = await gz("ny_xwalk.csv.gz", `${config.census.lodes}/ny/ny_xwalk.csv.gz`);
  const tract = sumJobs(wac, (b) => (tractIds.has(b.slice(0, 11)) ? b.slice(0, 11) : undefined));
  if (tract.size < tractIds.size / 2) throw new Error(`LODES: jobs in only ${tract.size} of ${tractIds.size} tracts; wrong file?`);
  const zOf = blockZcta(xw);
  const zip = sumJobs(wac, (b) => {
    const z = tractIds.has(b.slice(0, 11)) ? zOf.get(b) : undefined;
    return z && zipIds.has(z) ? z : undefined;
  });
  const nta = new Map<string, number>();
  for (const [t, n] of tract) {
    const k = ntaOf.get(t);
    if (k) nta.set(k, (nta.get(k) ?? 0) + n);
  }
  const obj = (m: Map<string, number>) => Object.fromEntries([...m].sort(([a], [b]) => a.localeCompare(b)));
  const nyc = [...tract.values()].reduce((a, b) => a + b, 0);
  return {
    jobs: { source: `LODES 8 WAC ${LODES_YEAR}`, year: LODES_YEAR, tract: obj(tract), nta: obj(nta), zip: obj(zip), city: { nyc } },
    inputs: { lodes_wac: `raw/lodes/${LODES_YEAR}/${wacName}`, lodes_xwalk: `raw/lodes/${LODES_YEAR}/ny_xwalk.csv.gz` },
  };
}

/** The older vintage's B19001 for NYC tracts (2010 geography) and counties, from the Data API. */
async function incomeThen() {
  const dir = paths.raw("acs", String(INCOME_THEN));
  const cols = ["NAME", ...INCOME_BRACKETS.map((_, i) => `B19001_${String(i + 2).padStart(3, "0")}E`)].join(",");
  if (!config.census.apiKey) throw new Error("set CENSUS_API_KEY (the Data API refuses keyless calls)");
  const api = `${config.census.api}/${INCOME_THEN}/acs/acs5?key=${encodeURIComponent(config.census.apiKey)}&get=${cols}`;
  const tracts = new Map<string, number[]>();
  for (const c of NYC_COUNTIES) {
    const f = await cached(dir, `b19001-tract-${c}.json`, `${api}&for=tract:*&in=state:36%20county:${c.slice(2)}`);
    for (const [k, v] of parseApiBrackets(await Bun.file(f).json(), "tract")) tracts.set(k, v);
  }
  const cf = await cached(dir, "b19001-county.json", `${api}&for=county:${NYC_COUNTIES.map((c) => c.slice(2)).join(",")}&in=state:36`);
  const counties = parseApiBrackets(await Bun.file(cf).json(), "county");
  const rf = await cached(paths.raw("census", "rel2020"), "tab20_tract20_tract10_natl.txt", `${config.census.relationships}/rel2020/tract/tab20_tract20_tract10_natl.txt`);
  const rel = parseTractRelationship(await Bun.file(rf).text());
  return { tracts, counties, rel, inputs: { b19001_then: dir.replace(paths.raw(), "raw"), tract_relationship: rf.replace(paths.raw(), "raw") } };
}

export async function buildAcs() {
  const store = openStore();
  const J = (b: Uint8Array | undefined) => JSON.parse(new TextDecoder().decode(b!));
  const root = J(await store.get(PUB + "manifest.json"));
  const geo = J(await store.get(PUB + root.datasets.geo.manifest));
  const zipIds = new Set(J(await store.get(PUB + geo.ids["zip-2020"])) as string[]);
  const tractIds = new Set(J(await store.get(PUB + geo.ids["tract-2020"])) as string[]);

  // Merge the tables into key -> one Est per field.
  const rows = new Map<string, Est[]>();
  const inputs: Record<string, string> = {};
  for (const t of TABLES) {
    const file = await download(t);
    inputs[t] = file.replace(paths.raw(), "raw");
    const fields = ACS_FIELDS.filter((f) => f[1] === t);
    const got = parseAcsTable(await Bun.file(file).text(), t, fields.map((f) => f[2]), (z) => zipIds.has(z));
    for (const [k, v] of got) {
      const row = rows.get(k) ?? ACS_FIELDS.map((): Est => [null, null]);
      fields.forEach((f, i) => (row[ACS_FIELDS.indexOf(f)] = v[i]!));
      rows.set(k, row);
    }
  }
  const pick = (prefix: string) => new Map([...rows].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k.slice(prefix.length), v]));
  const tracts = pick("tract:"), zips = pick("zip:"), counties = pick("county:");

  // Each tract's NTA: the NTA polygon holding a point on the tract's surface.
  const d = await Duck.open();
  await d.spatial();
  const nta = await d.all<{ tract: string; nta: string }>(`
    WITH t AS (SELECT geo_id, ST_PointOnSurface(geom) p FROM ST_Read(${q(paths.work("tiles", "tract-2020.geojsons"))})),
         n AS (SELECT geo_id, geom FROM ST_Read(${q(paths.work("tiles", "nta-2020.geojsons"))}))
    SELECT t.geo_id tract, any_value(n.geo_id) nta FROM t JOIN n ON ST_Contains(n.geom, t.p) GROUP BY 1`);
  d.close();
  const ntaOf = new Map(nta.map((r) => [r.tract, r.nta]));
  const ntas = rollUp(tracts, (k) => ntaOf.get(k));
  const city = rollUp(counties, () => "nyc");

  // A median does not sum: NTAs and the city get one interpolated from their summed brackets (ADR 0021).
  const bracketFile = await download("B19001");
  const bk = parseAcsTable(await Bun.file(bracketFile).text(), "B19001", INCOME_BRACKETS.map((_, i) => i + 2), (z) => zipIds.has(z));
  const counts = (prefix: string) => new Map([...bk].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k.slice(prefix.length), v.map((e) => e[0] ?? 0)]));
  const tractBk = counts("tract:"), countyBk = counts("county:");
  const ntaBk = sumBrackets(tractBk, (k) => ntaOf.get(k)), cityBk = sumBrackets(countyBk, () => "nyc");
  for (const [k, row] of ntas) row[MEDIAN] = [bracketMedian(ntaBk.get(k) ?? []), null];
  for (const [k, row] of city) row[MEDIAN] = [bracketMedian(cityBk.get(k) ?? []), null];
  const withMedian = [...tracts].filter(([k, r]) => tractIds.has(k) && r[MEDIAN]![0] !== null);
  const atCap = withMedian.filter(([, r]) => r[MEDIAN]![0]! >= INCOME_TOPCODE).length;

  let earlier: AcsIncome["earlier"];
  const thenInputs: Record<string, string> = {};
  try {
    const t = await incomeThen();
    const cpi = Math.round((CPI_U[ACS_YEAR]! / CPI_U[INCOME_THEN]!) * 1e4) / 1e4;
    const med = (c: number[] | undefined) => { const m = c ? bracketMedian(c, INCOME_BRACKETS, "null") : null; return m === null ? null : Math.round(m * cpi); };
    const tBk = crosswalkBrackets(t.tracts, t.rel);
    const nBk = sumBrackets(new Map([...tBk].filter(([k]) => tractIds.has(k))), (k) => ntaOf.get(k));
    const rec = (ids: Iterable<string>, m: Map<string, number[]>) => Object.fromEntries([...ids].sort().map((k) => [k, med(m.get(k))]));
    earlier = {
      vintage: `${INCOME_THEN} 5-year`,
      cpi_factor: cpi,
      tract: rec([...tractIds].filter((k) => tBk.has(k)), tBk),
      nta: rec(nBk.keys(), nBk),
      borough: rec(t.counties.keys(), t.counties),
      city: { nyc: med(sumBrackets(t.counties, () => "nyc").get("nyc")) },
    };
    Object.assign(thenInputs, t.inputs);
  } catch (e) {
    log(`acs: no ${INCOME_THEN} income for change (${(e as Error).message}); publishing without it`);
  }
  const income: AcsIncome = { brackets: INCOME_BRACKETS, derived: ["nta", "city"], topcoded_at: INCOME_TOPCODE, derived_top: INCOME_BRACKETS.at(-1)!, ...(earlier ? { earlier } : {}) };

  // Jobs beside residents (ADR 0032): best-effort, like the earlier income; the set publishes without it.
  let jobs: AcsJobs | undefined;
  const jobInputs: Record<string, string> = {};
  try {
    const j = await jobsFor(tractIds, zipIds, ntaOf);
    jobs = j.jobs;
    Object.assign(jobInputs, j.inputs);
    log(`acs: ${jobs.city.nyc.toLocaleString("en-US")} jobs in the city (${jobs.source}), ${Object.keys(jobs.tract).length} tracts`);
  } catch (e) {
    log(`acs: no LODES jobs (${(e as Error).message}); publishing without them`);
  }

  const missing = [...tractIds].filter((t) => !tracts.has(t));
  if (missing.length > 20) throw new Error(`ACS: ${missing.length} of ${tractIds.size} tracts missing; wrong file?`);
  const obj = (m: Map<string, Est[]>) => Object.fromEntries([...m].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, flat(v)]));
  const set = {
    name: `American Community Survey ${ACS_YEAR - 4}–${ACS_YEAR} 5-year estimates`,
    vintage: `${ACS_YEAR} 5-year`,
    /** Each row is [estimate, margin of error] for each field in turn; a margin is the 90% interval half-width. */
    fields: ACS_FIELDS.map((f) => f[0]),
    sources: Object.fromEntries(ACS_FIELDS.map((f) => [f[0], `${f[1]}_${String(f[2]).padStart(3, "0")}`])),
    tract: obj(new Map([...tracts].filter(([k]) => tractIds.has(k)))),
    nta: obj(ntas),
    zip: obj(zips),
    borough: obj(counties),
    city: obj(city),
    income,
    ...(jobs ? { jobs } : {}),
  };
  const setRel = await putHashed(store, "sets", "acs", "json", JSON.stringify(set));
  const c = city.get("nyc")!;
  const v = await publishDataset(store, {
    dataset: "acs",
    refreshed_at: new Date().toISOString(),
    source_updated_at: { acs: `${ACS_YEAR} 5-year` },
    watermark: null,
    inputs: { ...inputs, ...thenInputs, ...jobInputs },
    years: {},
    breaks: {},
    cubes: {},
    files: { set: setRel },
    headline: { vintage: set.vintage, population: c[0]![0], housing_units: c[1]![0], renter_occupied: c[5]![0], median_household_income: c[MEDIAN]![0], tracts: Object.keys(set.tract).length, ntas: ntas.size, zips: zips.size },
    // C13: B19013 caps tract and ZIP medians at "$250,000 or more"; NTA and city medians cap at $200,000+.
    quality: {
      version: QUALITY_VERSION,
      checked_at: new Date().toISOString(),
      measures: { median_household_income: { topcoded: { at: INCOME_TOPCODE, share: withMedian.length ? Math.round((atCap / withMedian.length) * 1000) / 1000 : 0, years: [ACS_YEAR] } } },
      issues: atCap ? [{ check: "cap", severity: "warn", measure: "median_household_income", level: "tract", year: ACS_YEAR,
        summary: `${Math.round((atCap / withMedian.length) * 1000) / 10}% of tracts sit at the source's cap of $250,000+; they tie at the top of any rank.` }] : [],
    },
    changes: { kind: "publish", summary: root.datasets.acs ? `ACS ${set.vintage} refreshed` : `Population and housing units (ACS ${set.vintage}) for every tract, NTA and ZIP` },
  });
  log(`acs: median household income ${c[MEDIAN]![0]} (city, interpolated), ${atCap} tracts capped${earlier ? `, change from ${earlier.vintage}` : ""}`);
  log(`acs: ${set.vintage}, ${Object.keys(set.tract).length} tracts (${missing.length} without a row), ${ntas.size} NTAs, ${zips.size} ZIPs; population ${c[0]![0]?.toLocaleString()}; ${v}`);
}
