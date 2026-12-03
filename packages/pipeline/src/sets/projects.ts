// What is being built, record by record: every DOB job filed in the last three years on each tax block
// (what kind, how big, its own words for the work), and the largest housing projects in each
// neighborhood over five years, named where HPD names them.
//
// Sources: DOB NOW job filings (w9ak-ipjd) and the older BIS job filings (ic3t-wcy2); City Planning's
// Housing Database project file (br6q-ssj3); HPD's affordable housing production by building
// (hg8x-zxpr) for project names. Columns are chosen from each table's own list, by name, from fixed
// candidate lists: owner, applicant and filer name columns are never on them.
import { mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { config, paths } from "../config";
import { log } from "../log";
import { hash8, openStore, publishDataset, PUB } from "../publish/publish";
import { ok, patiently } from "../sources/socrata/meta";

export const DOB_NOW_JOBS = "w9ak-ipjd";
export const BIS_JOBS = "ic3t-wcy2";
export const HOUSING_DB = "br6q-ssj3";
export const HPD_PRODUCTION = "hg8x-zxpr";
/** Calendar years of job filings kept (this year and the two before). */
export const JOB_YEARS = 3;
/** Years of housing projects ranked per neighborhood. */
export const HOUSING_YEARS = 5;
const TOP_NTA = 20;
const TOP_CITY = 100;

/** Output field -> candidate source columns, first present wins. */
export type Want = Record<string, string[]>;
const JOB_WANT: Want = {
  job: ["job_filing_number", "job__", "job_number"],
  type: ["job_type"],
  status: ["filing_status", "job_status_descrp", "current_status", "job_status"],
  filed: ["filing_date", "pre__filing_date"],
  borough: ["borough"],
  block: ["block"],
  lot: ["lot"],
  house: ["house_no", "house__", "house_number"],
  street: ["street_name"],
  st0: ["existing_stories", "existing_no_of_stories", "existingno_of_stories"],
  st1: ["proposed_no_of_stories", "proposed_stories"],
  u0: ["existing_dwelling_units", "existing_dwelling_unit"],
  u1: ["proposed_dwelling_units", "proposed_dwelling_unit"],
  cost: ["initial_cost", "estimated_job_costs", "total_est_fee"],
  desc: ["job_description", "job_descrip"],
};
const HOUSING_WANT: Want = {
  job: ["job_number"],
  type: ["job_type"],
  status: ["job_status"],
  bbl: ["bbl"],
  // The project file splits the address in two (addressnum, addressst); "address" is an older spelling.
  address: ["address"],
  house: ["addressnum"],
  street: ["addressst"],
  net: ["classanet"],
  prop: ["classaprop"],
  filed: ["datefiled"],
  done: ["datecomplt"],
  nta: ["nta2020", "ntacode2020", "nta"],
};
const HPD_WANT: Want = { name: ["project_name"], bbl: ["bbl"], units: ["all_counted_units", "total_units"] };

/** The columns to select: output field -> the first candidate the table has. Fields with none are left out. */
export function pick(want: Want, have: string[]) {
  const set = new Set(have);
  return Object.fromEntries(Object.entries(want).flatMap(([k, cs]) => {
    const c = cs.find((x) => set.has(x));
    return c ? [[k, c]] : [];
  })) as Record<string, string>;
}

/** A Socrata cell as text: strings, numbers and booleans as written, anything else (null, objects) as "". */
export const str = (v: unknown): string =>
  typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" || typeof v === "bigint" ? String(v) : "";

const BORO: Record<string, string> = { MANHATTAN: "1", BRONX: "2", BROOKLYN: "3", QUEENS: "4", "STATEN ISLAND": "5", "1": "1", "2": "2", "3": "3", "4": "4", "5": "5" };
/** A ten-digit BBL from borough (name or code), block and lot; null when any part is missing. */
export function bblOf(borough: unknown, block: unknown, lot: unknown) {
  const b = BORO[str(borough).trim().toUpperCase()];
  const bl = Number.parseInt(str(block), 10);
  const lt = Number.parseInt(str(lot), 10);
  if (!b || !Number.isFinite(bl) || !Number.isFinite(lt) || bl <= 0) return null;
  return `${b}${String(bl).padStart(5, "0")}${String(lt).padStart(4, "0")}`;
}

/** "2024-03-07T00:00:00.000" or "03/07/2024" as "2024-03-07". */
export function isoDay(v: unknown) {
  const s = str(v).trim();
  const m = s.match(/^(\d{4})-(\d\d)-(\d\d)/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const u = s.match(/^(\d\d?)\/(\d\d?)\/(\d{4})/);
  return u ? `${u[3]}-${u[1]!.padStart(2, "0")}-${u[2]!.padStart(2, "0")}` : null;
}

const num = (v: unknown) => {
  const n = Number(str(v).replace(/[$,]/g, ""));
  return Number.isFinite(n) && str(v).trim() !== "" ? n : null;
};
const text = (v: unknown, max = 200) => {
  const s = str(v).replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
};

const headers = (): Record<string, string> => (config.socrata.appToken ? { "X-App-Token": config.socrata.appToken } : {});
/**
 * A JSON request with the body read under the same timeout, retried with a logged reason. A silent
 * ten-minute timeout per try once used a sets run's whole hour with no line in the log (hpdopen,
 * Nov 30); now each slow or failed page says so, and a stalled one gives up after five minutes.
 */
function getJson<T>(u: URL | string): Promise<T> {
  return patiently(String(u).slice(0, 160), 300_000, async (signal) => (await ok(await fetch(u, { headers: headers(), signal })).json()) as T);
}

const PAGE = 50_000;

/**
 * One page of a pull: the chosen columns aliased f_<key> (some field names, like desc, type and
 * status, are SoQL words), plus :id to page by, rows after `after` in :id order.
 */
export function pageUrl(domain: string, id: string, cols: Record<string, string>, where: string, after?: string): URL {
  const u = new URL(`${domain}/resource/${id}.json`);
  u.searchParams.set("$select", [":id", ...Object.entries(cols).map(([k, c]) => `${c} AS f_${k}`)].join(", "));
  u.searchParams.set("$where", after === undefined ? where : `(${where}) AND :id > '${after.replace(/'/g, "''")}'`);
  u.searchParams.set("$order", ":id");
  u.searchParams.set("$limit", String(PAGE));
  return u;
}

/** Every matching row of the chosen columns, cached by day under raw/projects/<id>/. */
export async function pull(id: string, want: Want, where: (cols: Record<string, string>) => string, domain = config.socrata.domain) {
  const meta = await getJson<{ rowsUpdatedAt: number; columns: { fieldName: string }[] }>(`${domain}/api/views/${id}.json`);
  const cols = pick(want, meta.columns.map((c) => c.fieldName));
  const stamp = new Date(meta.rowsUpdatedAt * 1000).toISOString().slice(0, 10);
  const dir = paths.raw("projects", id);
  await mkdir(dir, { recursive: true });
  const sig = hash8(new TextEncoder().encode(JSON.stringify([cols, where(cols)])));
  const file = `${dir}/${stamp}-${sig}.json`;
  if (await Bun.file(file).exists()) return { rows: (await Bun.file(file).json()) as Record<string, unknown>[], stamp, cols };
  const rows: Record<string, unknown>[] = [];
  // Keyset paging: each page asks for rows past the last :id seen. Offset paging slowed with depth
  // (2 s at offset 0, 12 s at 500,000 on wvxf-dwi5), so ~60 pages of open violations used the hour.
  for (let after: string | undefined; ; ) {
    const page = await getJson<Record<string, unknown>[]>(pageUrl(domain, id, cols, where(cols), after));
    for (const r of page) rows.push(Object.fromEntries(Object.entries(r).flatMap(([k, v]) => (k.startsWith("f_") ? [[k.slice(2), v]] : []))));
    log(`projects: ${id} ${rows.length.toLocaleString()} rows so far`);
    if (page.length < PAGE) break;
    after = str(page.at(-1)?.[":id"]);
    if (!after) throw new Error(`${id}: a full page came back without :id, so the next page can't start after it`);
  }
  await Bun.write(file, JSON.stringify(rows));
  log(`projects: ${id} ${rows.length.toLocaleString()} rows (${Object.keys(cols).join(", ")})`);
  return { rows, stamp, cols };
}

/** One job row: [bbl, source, job, type, status, filed, stories before, after, homes before, after, cost, description, address]. */
export function jobRow(r: Record<string, unknown>, source: "now" | "bis") {
  const bbl = bblOf(r.borough, r.block, r.lot);
  const filed = isoDay(r.filed);
  if (!bbl || !filed) return null;
  const address = [text(r.house, 20), text(r.street, 60)].filter(Boolean).join(" ") || null;
  return [bbl, source, text(r.job, 30), text(r.type, 40), text(r.status, 60), filed, num(r.st0), num(r.st1), num(r.u0), num(r.u1), num(r.cost), text(r.desc, 240), address] as const;
}

export async function buildProjects() {
  const now = new Date();
  const y0 = now.getUTCFullYear() - (JOB_YEARS - 1);
  const yearsMdy = (c: string) => Array.from({ length: JOB_YEARS }, (_, i) => `${c} like '%/${y0 + i}%'`).join(" OR ");
  const dateWhere = (c: string, y: number) => `${c} >= '${y}-01-01T00:00:00'`;

  const nowJobs = await pull(DOB_NOW_JOBS, JOB_WANT, (c) => dateWhere(c.filed!, y0));
  const bisJobs = await pull(BIS_JOBS, JOB_WANT, (c) => yearsMdy(c.filed!));
  const byShard = new Map<string, Record<string, unknown[][]>>();
  const seen = new Set<string>();
  let jobs = 0;
  for (const [src, set] of [["now", nowJobs], ["bis", bisJobs]] as const) {
    for (const r of set.rows) {
      const row = jobRow(r, src);
      if (!row || row[5]! < `${y0}-01-01`) continue;
      // BIS has a row per document of a job; DOB NOW a row per filing. One row per job and lot.
      const key = `${src}|${row[2]}|${row[0]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const shard = row[0].slice(0, 4);
      const block = row[0].slice(0, 6);
      const s = byShard.get(shard) ?? byShard.set(shard, {}).get(shard)!;
      (s[block] ??= []).push([...row]);
      jobs++;
    }
  }
  for (const s of byShard.values()) for (const rows of Object.values(s)) rows.sort((a, b) => String(b[5]).localeCompare(String(a[5])) || String(a[0]).localeCompare(String(b[0])));

  const yH = now.getUTCFullYear() - HOUSING_YEARS;
  const housing = await pull(HOUSING_DB, HOUSING_WANT, (c) => `${dateWhere(c.filed!, yH)}${c.done ? ` OR ${dateWhere(c.done, yH)}` : ""}`);
  const hpd = await pull(HPD_PRODUCTION, HPD_WANT, (c) => (c.name ? `${c.name} IS NOT NULL` : "1=1"));
  const nameOf = new Map<string, { name: string; units: number | null }>();
  for (const r of hpd.rows) {
    const bbl = str(r.bbl).replace(/\.0+$/, "");
    const name = text(r.name, 120);
    if (/^[1-5]\d{9}$/.test(bbl) && name && !nameOf.has(bbl)) nameOf.set(bbl, { name, units: num(r.units) });
  }
  /** [name, address, bbl, job type, status, net homes, proposed homes, filed, completed, NTA, affordable homes (HPD)]. */
  const projects = housing.rows.map((r) => {
    const bbl = str(r.bbl).replace(/\.0+$/, "");
    const named = nameOf.get(bbl);
    const address = text(r.address, 80) ?? ([text(r.house, 20), text(r.street, 60)].filter(Boolean).join(" ") || null);
    return [named?.name ?? null, address, /^[1-5]\d{9}$/.test(bbl) ? bbl : null, text(r.type, 30), text(r.status, 40),
      num(r.net), num(r.prop), isoDay(r.filed), isoDay(r.done), text(r.nta, 10), named?.units ?? null] as const;
  }).filter((p) => (p[5] ?? 0) !== 0);
  const bigFirst = (a: (typeof projects)[number], b: (typeof projects)[number]) => Math.abs(b[5] ?? 0) - Math.abs(a[5] ?? 0);
  const byNta = new Map<string, (typeof projects)[number][]>();
  for (const p of projects) if (p[9]) (byNta.get(p[9]) ?? byNta.set(p[9], []).get(p[9])!).push(p);
  const housingFile = {
    v: 1,
    since: yH,
    fields: ["name", "address", "bbl", "job_type", "status", "net_homes", "proposed_homes", "filed", "completed", "nta", "affordable_homes"],
    /** The largest projects citywide by net homes (demolitions count against). */
    city: [...projects].sort(bigFirst).slice(0, TOP_CITY),
    /** NTA -> its largest projects, and [projects, net homes] in total. */
    nta: Object.fromEntries([...byNta].map(([n, ps]) => [n, { top: [...ps].sort(bigFirst).slice(0, TOP_NTA), projects: ps.length, net_homes: ps.reduce((a, p) => a + (p[5] ?? 0), 0) }])),
  };

  const store = openStore();
  const sig = createHash("sha256").update(JSON.stringify([nowJobs.stamp, bisJobs.stamp, housing.stamp, hpd.stamp, jobs, projects.length, y0])).digest("hex");
  const base = `projects/${hash8(sig)}/`;
  for (const [shard, blocks] of byShard) await store.put(`${PUB}${base}jobs/${shard}.json`, JSON.stringify(blocks), "application/json");
  await store.put(`${PUB}${base}housing.json`, JSON.stringify(housingFile), "application/json");
  const index = {
    v: 1,
    since: `${y0}-01-01`,
    /** jobs/<first 4 digits of the BBL>.json: tax block (first 6 digits) -> rows, newest first. */
    job_fields: ["bbl", "source", "job", "type", "status", "filed", "stories_before", "stories_after", "homes_before", "homes_after", "cost", "description", "address"],
    shards: [...byShard.keys()].sort(),
  };
  await store.put(`${PUB}${base}index.json`, JSON.stringify(index), "application/json");
  const v = await publishDataset(store, {
    dataset: "projects",
    refreshed_at: now.toISOString(),
    source_updated_at: { [DOB_NOW_JOBS]: nowJobs.stamp, [BIS_JOBS]: bisJobs.stamp, [HOUSING_DB]: housing.stamp, [HPD_PRODUCTION]: hpd.stamp },
    watermark: null,
    inputs: { projects: paths.raw("projects").replace(paths.raw(), "raw") },
    years: {},
    breaks: {},
    cubes: {},
    files: { index: `${base}index.json`, jobs: `${base}jobs/`, housing: `${base}housing.json` },
    headline: { jobs, blocks: [...byShard.values()].reduce((a, s) => a + Object.keys(s).length, 0), housing_projects: projects.length, named: projects.filter((p) => p[0]).length },
    changes: { kind: "publish", summary: `${jobs.toLocaleString("en-US")} DOB jobs since ${y0} by block, and ${projects.length.toLocaleString("en-US")} housing projects since ${yH}` },
  });
  log(`projects: ${jobs} jobs on ${byShard.size} shards, ${projects.length} housing projects (${housingFile.city.filter((p) => p[0]).length} of the top ${TOP_CITY} named); ${v}`);
}
