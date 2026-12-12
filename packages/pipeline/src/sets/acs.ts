// Denominators: people and homes per place, from ACS 5-year summary files, plus median household
// income change (2015-2019 via Data API) and LODES 8 jobs beside residents (ADR 0032).
import { QUALITY_VERSION, type AcsIncome, type AcsJobs } from "@bludhaven/schema";
import { config, paths } from "../config";
import { censusApiJson, censusApiKey, censusNum, loadTractRelationship, ntaOfTracts, NYC_COUNTIES, parseTractRelationship, sumEst, type Est } from "../io/census";
import { cachedFetch } from "../io/fetch";
import { log } from "../log";
import { openStore, publishSet, putHashed, readGeoIds, readPubJson } from "../publish/publish";

export { NYC_COUNTIES, parseTractRelationship, sumEst, type Est };

export const ACS_YEAR = 2024;
const BASE = `${config.census.summaryFiles}/${ACS_YEAR}/table-based-SF/data/5YRData`;

export const ACS_FIELDS = [
  ["population", "B01003", 1], ["housing_units", "B25002", 1], ["occupied", "B25002", 2], ["vacant", "B25002", 3],
  ["owner_occupied", "B25003", 2], ["renter_occupied", "B25003", 3], ["households", "B19001", 1],
  ["median_household_income", "B19013", 1], ["hispanic", "B03002", 12], ["nh_white", "B03002", 3],
  ["nh_black", "B03002", 4], ["nh_asian", "B03002", 6], ["nh_aian", "B03002", 5],
  ["nh_nhpi", "B03002", 7], ["nh_other", "B03002", 8], ["nh_two_or_more", "B03002", 9],
] as const;
const TABLES = [...new Set(ACS_FIELDS.map((f) => f[1]))];
const MEDIAN = ACS_FIELDS.findIndex((f) => f[0] === "median_household_income");

export const INCOME_BRACKETS = [0, 10000, 15000, 20000, 25000, 30000, 35000, 40000, 45000, 50000, 60000, 75000, 100000, 125000, 150000, 200000];
export const INCOME_TOPCODE = 250001;
export const INCOME_THEN = 2019;
export const CPI_U: Record<number, number> = { 2019: 255.657, 2024: 313.689 };
export const LODES_YEAR = 2022;

/** Linear median of grouped bracket counts; open top bracket returns its lower bound or null. */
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

export function parseApiBrackets(json: string[][], level: "tract" | "county") {
  const [head, ...rows] = json;
  const cols = INCOME_BRACKETS.map((_, i) => head!.indexOf(`B19001_${String(i + 2).padStart(3, "0")}E`));
  if (cols.some((c) => c < 0)) throw new Error("B19001: missing bracket columns");
  const st = head!.indexOf("state"), co = head!.indexOf("county"), tr = head!.indexOf("tract");
  const out = new Map<string, number[]>();
  for (const r of rows) out.set(level === "tract" ? `${r[st]}${r[co]}${r[tr]}` : `${r[st]}${r[co]}`, cols.map((c) => Math.max(0, Number(r[c]) || 0)));
  return out;
}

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
      if ((NYC_COUNTIES as readonly string[]).includes(id.slice(0, 5))) key = `tract:${id}`;
    } else if (r.startsWith("860Z200US")) {
      const z = r.slice(9, 14);
      if (keepZip(z)) key = `zip:${z}`;
    } else if (r.startsWith("0500000US36")) {
      const c = r.slice(9, 14);
      if ((NYC_COUNTIES as readonly string[]).includes(c)) key = `county:${c}`;
    }
    if (!key) continue;
    const f = r.trim().split("|");
    out.set(key, cols.map(([e, m]) => [censusNum(f[e]), censusNum(f[m])]));
  }
  return out;
}

export function rollUp(rows: Map<string, Est[]>, parentOf: (key: string) => string | null | undefined) {
  const groups = new Map<string, Est[][]>();
  for (const [k, v] of rows) {
    const p = parentOf(k);
    if (p) (groups.get(p) ?? groups.set(p, []).get(p)!).push(v);
  }
  return new Map([...groups].map(([p, g]) => [p, g[0]!.map((_, i) => sumEst(g.map((v) => v[i]!)))]));
}

const download = (table: string) =>
  cachedFetch(paths.raw("acs", String(ACS_YEAR)), `acsdt5y${ACS_YEAR}-${table.toLowerCase()}.dat`, `${BASE}/acsdt5y${ACS_YEAR}-${table.toLowerCase()}.dat`);

const cells = (line: string) => line.split(",").map((c) => c.replace(/^"|"$/g, ""));

export function sumJobs(wac: string, group: (block: string) => string | undefined): Map<string, number> {
  const lines = wac.split(/\r?\n/);
  const head = cells(lines[0] ?? "");
  const gi = head.indexOf("w_geocode"), ci = head.indexOf("C000");
  if (gi < 0 || ci < 0) throw new Error("LODES WAC: no w_geocode or C000 column");
  const out = new Map<string, number>();
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i]) continue;
    const r = cells(lines[i]!);
    const k = group(r[gi]!.padStart(15, "0")), n = Number(r[ci]);
    if (k && Number.isFinite(n)) out.set(k, (out.get(k) ?? 0) + n);
  }
  return out;
}

export function blockZcta(xwalk: string): Map<string, string> {
  const lines = xwalk.split(/\r?\n/);
  const head = cells(lines[0] ?? "");
  const bi = head.indexOf("tabblk2020"), zi = head.indexOf("zcta");
  if (bi < 0 || zi < 0) throw new Error("LODES crosswalk: no tabblk2020 or zcta column");
  const out = new Map<string, string>();
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i]) continue;
    const r = cells(lines[i]!);
    if (r[zi] && r[zi] !== "99999") out.set(r[bi]!.padStart(15, "0"), r[zi]);
  }
  return out;
}

async function jobsFor(tractIds: Set<string>, zipIds: Set<string>, ntaOf: Map<string, string>): Promise<{ jobs: AcsJobs; inputs: Record<string, string> }> {
  const dir = paths.raw("lodes", String(LODES_YEAR));
  const gz = async (name: string, url: string) =>
    new TextDecoder().decode(Bun.gunzipSync(await Bun.file(await cachedFetch(dir, name, url, { noRedirect: true })).bytes()));
  const wacName = `ny_wac_S000_JT00_${LODES_YEAR}.csv.gz`;
  const wac = await gz(wacName, `${config.census.lodes}/ny/wac/${wacName}`);
  const xw = await gz("ny_xwalk.csv.gz", `${config.census.lodes}/ny/ny_xwalk.csv.gz`);
  const tract = sumJobs(wac, (b) => (tractIds.has(b.slice(0, 11)) ? b.slice(0, 11) : undefined));
  if (tract.size < tractIds.size / 2) throw new Error(`LODES: jobs in only ${tract.size} of ${tractIds.size} tracts; wrong file?`);
  const zOf = blockZcta(xw);
  const zip = sumJobs(wac, (b) => { const z = tractIds.has(b.slice(0, 11)) ? zOf.get(b) : undefined; return z && zipIds.has(z) ? z : undefined; });
  const nta = new Map<string, number>();
  for (const [t, n] of tract) { const k = ntaOf.get(t); if (k) nta.set(k, (nta.get(k) ?? 0) + n); }
  const obj = (m: Map<string, number>) => Object.fromEntries([...m].sort(([a], [b]) => a.localeCompare(b)));
  return {
    jobs: { source: `LODES 8 WAC ${LODES_YEAR}`, year: LODES_YEAR, tract: obj(tract), nta: obj(nta), zip: obj(zip), city: { nyc: [...tract.values()].reduce((a, b) => a + b, 0) } },
    inputs: { lodes_wac: `raw/lodes/${LODES_YEAR}/${wacName}`, lodes_xwalk: `raw/lodes/${LODES_YEAR}/ny_xwalk.csv.gz` },
  };
}

async function incomeThen() {
  const dir = paths.raw("acs", String(INCOME_THEN));
  const cols = ["NAME", ...INCOME_BRACKETS.map((_, i) => `B19001_${String(i + 2).padStart(3, "0")}E`)].join(",");
  const api = `${config.census.api}/${INCOME_THEN}/acs/acs5?key=${encodeURIComponent(censusApiKey())}&get=${cols}`;
  const tracts = new Map<string, number[]>();
  for (const c of NYC_COUNTIES)
    for (const [k, v] of parseApiBrackets(await censusApiJson<string[][]>(dir, `b19001-tract-${c}.json`, `${api}&for=tract:*&in=state:36%20county:${c.slice(2)}`), "tract"))
      tracts.set(k, v);
  const counties = parseApiBrackets(await censusApiJson<string[][]>(dir, "b19001-county.json", `${api}&for=county:${NYC_COUNTIES.map((c) => c.slice(2)).join(",")}&in=state:36`), "county");
  const { file: rf, rel } = await loadTractRelationship();
  return { tracts, counties, rel, inputs: { b19001_then: dir.replace(paths.raw(), "raw"), tract_relationship: rf.replace(paths.raw(), "raw") } };
}

export async function buildAcs() {
  const store = openStore();
  const root = await readPubJson<{ datasets: Record<string, unknown> }>(store, "manifest.json");
  const zipIds = new Set(await readGeoIds(store, "zip-2020"));
  const tractIds = new Set(await readGeoIds(store, "tract-2020"));

  const rows = new Map<string, Est[]>();
  const inputs: Record<string, string> = {};
  for (const t of TABLES) {
    const file = await download(t);
    inputs[t] = file.replace(paths.raw(), "raw");
    const fields = ACS_FIELDS.filter((f) => f[1] === t);
    for (const [k, v] of parseAcsTable(await Bun.file(file).text(), t, fields.map((f) => f[2]), (z) => zipIds.has(z))) {
      const row = rows.get(k) ?? ACS_FIELDS.map((): Est => [null, null]);
      fields.forEach((f, i) => (row[ACS_FIELDS.indexOf(f)] = v[i]!));
      rows.set(k, row);
    }
  }
  const pick = (prefix: string) => new Map([...rows].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k.slice(prefix.length), v]));
  const tracts = pick("tract:"), zips = pick("zip:"), counties = pick("county:");
  const ntaOf = await ntaOfTracts();
  const ntas = rollUp(tracts, (k) => ntaOf.get(k));
  const city = rollUp(counties, () => "nyc");

  const bk = parseAcsTable(await Bun.file(await download("B19001")).text(), "B19001", INCOME_BRACKETS.map((_, i) => i + 2), (z) => zipIds.has(z));
  const counts = (prefix: string) => new Map([...bk].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k.slice(prefix.length), v.map((e) => e[0] ?? 0)]));
  const ntaBk = sumBrackets(counts("tract:"), (k) => ntaOf.get(k)), cityBk = sumBrackets(counts("county:"), () => "nyc");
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
    earlier = { vintage: `${INCOME_THEN} 5-year`, cpi_factor: cpi, tract: rec([...tractIds].filter((k) => tBk.has(k)), tBk), nta: rec(nBk.keys(), nBk), borough: rec(t.counties.keys(), t.counties), city: { nyc: med(sumBrackets(t.counties, () => "nyc").get("nyc")) } };
    Object.assign(thenInputs, t.inputs);
  } catch (e) { log(`acs: no ${INCOME_THEN} income for change (${(e as Error).message}); publishing without it`); }
  const income: AcsIncome = { brackets: INCOME_BRACKETS, derived: ["nta", "city"], topcoded_at: INCOME_TOPCODE, derived_top: INCOME_BRACKETS.at(-1)!, ...(earlier ? { earlier } : {}) };

  let jobs: AcsJobs | undefined;
  const jobInputs: Record<string, string> = {};
  try {
    const j = await jobsFor(tractIds, zipIds, ntaOf);
    jobs = j.jobs;
    Object.assign(jobInputs, j.inputs);
    log(`acs: ${jobs.city.nyc.toLocaleString("en-US")} jobs in the city (${jobs.source}), ${Object.keys(jobs.tract).length} tracts`);
  } catch (e) { log(`acs: no LODES jobs (${(e as Error).message}); publishing without them`); }

  const missing = [...tractIds].filter((t) => !tracts.has(t));
  if (missing.length > 20) throw new Error(`ACS: ${missing.length} of ${tractIds.size} tracts missing; wrong file?`);
  const obj = (m: Map<string, Est[]>) => Object.fromEntries([...m].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, v.flat()]));
  const set = {
    name: `American Community Survey ${ACS_YEAR - 4}–${ACS_YEAR} 5-year estimates`,
    vintage: `${ACS_YEAR} 5-year`,
    fields: ACS_FIELDS.map((f) => f[0]),
    sources: Object.fromEntries(ACS_FIELDS.map((f) => [f[0], `${f[1]}_${String(f[2]).padStart(3, "0")}`])),
    tract: obj(new Map([...tracts].filter(([k]) => tractIds.has(k)))),
    nta: obj(ntas), zip: obj(zips), borough: obj(counties), city: obj(city), income, ...(jobs ? { jobs } : {}),
  };
  const setRel = await putHashed(store, "sets", "acs", "json", JSON.stringify(set));
  const c = city.get("nyc")!;
  const v = await publishSet(store, {
    dataset: "acs",
    source_updated_at: { acs: `${ACS_YEAR} 5-year` },
    inputs: { ...inputs, ...thenInputs, ...jobInputs },
    files: { set: setRel },
    headline: { vintage: set.vintage, population: c[0]![0], housing_units: c[1]![0], renter_occupied: c[5]![0], median_household_income: c[MEDIAN]![0], tracts: Object.keys(set.tract).length, ntas: ntas.size, zips: zips.size },
    quality: {
      version: QUALITY_VERSION,
      checked_at: new Date().toISOString(),
      measures: { median_household_income: { topcoded: { at: INCOME_TOPCODE, share: withMedian.length ? Math.round((atCap / withMedian.length) * 1000) / 1000 : 0, years: [ACS_YEAR] } } },
      issues: atCap ? [{ check: "cap", severity: "warn", measure: "median_household_income", level: "tract", year: ACS_YEAR, summary: `${Math.round((atCap / withMedian.length) * 1000) / 10}% of tracts sit at the source's cap of $250,000+; they tie at the top of any rank.` }] : [],
    },
    changes: { kind: "publish", summary: root?.datasets.acs ? `ACS ${set.vintage} refreshed` : `Population and housing units (ACS ${set.vintage}) for every tract, NTA and ZIP` },
  });
  log(`acs: median household income ${c[MEDIAN]![0]} (city, interpolated), ${atCap} tracts capped${earlier ? `, change from ${earlier.vintage}` : ""}`);
  log(`acs: ${set.vintage}, ${Object.keys(set.tract).length} tracts (${missing.length} without a row), ${ntas.size} NTAs, ${zips.size} ZIPs; population ${c[0]![0]?.toLocaleString()}; ${v}`);
}
