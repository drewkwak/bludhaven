// What is being built, record by record: DOB NOW + BIS job filings over the last 3 years by tax
// block, and the largest housing projects per NTA over 5 years (with HPD affordable project names).
import { paths } from "../config";
import { pageUrl, pick, pullSocrataRows as pull, type Want } from "../io/fetch";
import { bbl10, bblOf, isoDay, num, str, text } from "../io/fields";
import { log } from "../log";
import { hash8, openStore, PUB, publishSet } from "../publish/publish";

export { bblOf, isoDay, pageUrl, pick, pull, str, type Want };

export const DOB_NOW_JOBS = "w9ak-ipjd";
export const BIS_JOBS = "ic3t-wcy2";
export const HOUSING_DB = "br6q-ssj3";
export const HPD_PRODUCTION = "hg8x-zxpr";
export const JOB_YEARS = 3;
export const HOUSING_YEARS = 5;
const TOP_NTA = 20;
const TOP_CITY = 100;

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
  job: ["job_number"], type: ["job_type"], status: ["job_status"], bbl: ["bbl"], address: ["address"],
  house: ["addressnum"], street: ["addressst"], net: ["classanet"], prop: ["classaprop"],
  filed: ["datefiled"], done: ["datecomplt"], nta: ["nta2020", "ntacode2020", "nta"],
};
const HPD_WANT: Want = { name: ["project_name"], bbl: ["bbl"], units: ["all_counted_units", "total_units"] };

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
      if (!row || row[5] < `${y0}-01-01`) continue;
      const key = `${src}|${row[2]}|${row[0]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const shard = row[0].slice(0, 4), block = row[0].slice(0, 6);
      ((byShard.get(shard) ?? byShard.set(shard, {}).get(shard)!)[block] ??= []).push([...row]);
      jobs++;
    }
  }
  for (const s of byShard.values()) for (const rows of Object.values(s)) rows.sort((a, b) => String(b[5]).localeCompare(String(a[5])) || String(a[0]).localeCompare(String(b[0])));

  const yH = now.getUTCFullYear() - HOUSING_YEARS;
  const housing = await pull(HOUSING_DB, HOUSING_WANT, (c) => `${dateWhere(c.filed!, yH)}${c.done ? ` OR ${dateWhere(c.done, yH)}` : ""}`);
  const hpd = await pull(HPD_PRODUCTION, HPD_WANT, (c) => (c.name ? `${c.name} IS NOT NULL` : "1=1"));
  const nameOf = new Map<string, { name: string; units: number | null }>();
  for (const r of hpd.rows) {
    const bbl = bbl10(r.bbl), name = text(r.name, 120);
    if (bbl && name && !nameOf.has(bbl)) nameOf.set(bbl, { name, units: num(r.units) });
  }
  const projects = housing.rows.map((r) => {
    const bbl = bbl10(r.bbl), named = bbl ? nameOf.get(bbl) : undefined;
    const address = text(r.address, 80) ?? ([text(r.house, 20), text(r.street, 60)].filter(Boolean).join(" ") || null);
    return [named?.name ?? null, address, bbl, text(r.type, 30), text(r.status, 40), num(r.net), num(r.prop), isoDay(r.filed), isoDay(r.done), text(r.nta, 10), named?.units ?? null] as const;
  }).filter((p) => (p[5] ?? 0) !== 0);
  const bigFirst = (a: (typeof projects)[number], b: (typeof projects)[number]) => Math.abs(b[5] ?? 0) - Math.abs(a[5] ?? 0);
  const byNta = new Map<string, (typeof projects)[number][]>();
  for (const p of projects) if (p[9]) (byNta.get(p[9]) ?? byNta.set(p[9], []).get(p[9])!).push(p);
  const housingFile = {
    v: 1, since: yH,
    fields: ["name", "address", "bbl", "job_type", "status", "net_homes", "proposed_homes", "filed", "completed", "nta", "affordable_homes"],
    city: [...projects].sort(bigFirst).slice(0, TOP_CITY),
    nta: Object.fromEntries([...byNta].map(([n, ps]) => [n, { top: [...ps].sort(bigFirst).slice(0, TOP_NTA), projects: ps.length, net_homes: ps.reduce((a, p) => a + (p[5] ?? 0), 0) }])),
  };

  const store = openStore();
  const base = `projects/${hash8(JSON.stringify([nowJobs.stamp, bisJobs.stamp, housing.stamp, hpd.stamp, jobs, projects.length, y0]))}/`;
  for (const [shard, blocks] of byShard) await store.put(`${PUB}${base}jobs/${shard}.json`, JSON.stringify(blocks), "application/json");
  await store.put(`${PUB}${base}housing.json`, JSON.stringify(housingFile), "application/json");
  await store.put(`${PUB}${base}index.json`, JSON.stringify({
    v: 1, since: `${y0}-01-01`,
    job_fields: ["bbl", "source", "job", "type", "status", "filed", "stories_before", "stories_after", "homes_before", "homes_after", "cost", "description", "address"],
    shards: [...byShard.keys()].sort(),
  }), "application/json");
  const v = await publishSet(store, {
    dataset: "projects",
    refreshed_at: now.toISOString(),
    source_updated_at: { [DOB_NOW_JOBS]: nowJobs.stamp, [BIS_JOBS]: bisJobs.stamp, [HOUSING_DB]: housing.stamp, [HPD_PRODUCTION]: hpd.stamp },
    inputs: { projects: paths.raw("projects").replace(paths.raw(), "raw") },
    files: { index: `${base}index.json`, jobs: `${base}jobs/`, housing: `${base}housing.json` },
    headline: { jobs, blocks: [...byShard.values()].reduce((a, s) => a + Object.keys(s).length, 0), housing_projects: projects.length, named: projects.filter((p) => p[0]).length },
    changes: { kind: "publish", summary: `${jobs.toLocaleString("en-US")} DOB jobs since ${y0} by block, and ${projects.length.toLocaleString("en-US")} housing projects since ${yH}` },
  });
  log(`projects: ${jobs} jobs on ${byShard.size} shards, ${projects.length} housing projects (${housingFile.city.filter((p) => p[0]).length} of the top ${TOP_CITY} named); ${v}`);
}
