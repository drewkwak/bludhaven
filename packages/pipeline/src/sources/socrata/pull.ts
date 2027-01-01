// Event datasets from NYC Open Data, pulled as yearly counts aggregated by Socrata itself, so a pull
// is a few thousand rows instead of millions. Raw responses are kept as they arrived, plus .sha256.
// (Spike C's watermark pipeline replaces these whole-year pulls once Actions can run again; the
// warehouse layout and the cubes built from it stay the same.)
import { mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { config, paths } from "../../config";
import { log } from "../../log";
import { listOf, parsed } from "../../publish/loose";
import { checkEvictionKinds, EVICTIONS, RESIDENTIAL_EVICTION } from "./evictions";
import { viewMeta } from "./meta";

export interface EventSource {
  dataset: string;
  id: string;
  name: string;
  /** SoQL date column. */
  date: string;
  /** Columns that identify the area, grouped on. */
  area: string[];
  where?: string;
  from: number;
  /** What to aggregate; counts rows by default. */
  agg?: string;
}

export const EVENT_SOURCES: EventSource[] = [
  { dataset: "hpd", id: "wvxf-dwi5", name: "HPD housing code violations", date: "inspectiondate", area: ["boroid", "censustract"], from: 2010 },
  { dataset: "evictions", id: EVICTIONS, name: "Evictions executed by city marshals", date: "executed_date", area: ["borough", "census_tract"],
    where: RESIDENTIAL_EVICTION, from: 2017 },
  { dataset: "311", id: "erm2-nwe9", name: "311 service requests", date: "created_date", area: ["incident_zip"], from: 2020 },
  { dataset: "affordable", id: "hg8x-zxpr", name: "Affordable housing units started (Housing New York)", date: "project_start_date", area: ["borough", "census_tract"],
    from: 2014, agg: "sum(all_counted_units)" },
  { dataset: "dob", id: "rbx6-tga4", name: "DOB NOW building permits issued", date: "issued_date", area: ["borough", "census_tract"], from: 2017 },
];

async function soql(id: string, params: Record<string, string>) {
  const u = new URL(`${config.socrata.domain}/resource/${id}.json`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const headers: Record<string, string> = config.socrata.appToken ? { "X-App-Token": config.socrata.appToken } : {};
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(u, { headers, signal: AbortSignal.timeout(300_000) });
    if (res.ok) return new Uint8Array(await res.arrayBuffer());
    if (attempt >= 3) throw new Error(`${id}: HTTP ${res.status} ${await res.text()}`);
    await Bun.sleep(2000 * 2 ** attempt);
  }
}

export async function pullSource(s: EventSource) {
  const meta = await viewMeta(s.id);
  const updated = new Date(meta.rowsUpdatedAt * 1000).toISOString();
  // Before anything is written: a kind of eviction the filter doesn't know would be dropped quietly.
  if (s.id === EVICTIONS) await checkEvictionKinds(async (p) => listOf(parsed(await soql(s.id, p))));
  // Named by the filter too, so a changed filter never reuses years pulled under the old one.
  const filter = s.where ? `-${createHash("sha256").update(s.where).digest("hex").slice(0, 6)}` : "";
  const dir = paths.raw("socrata", s.id, `${updated.slice(0, 10)}${filter}`);
  await mkdir(dir, { recursive: true });
  const thisYear = new Date().getFullYear();
  for (let y = s.from; y <= thisYear; y++) {
    const file = `${dir}/${y}.json`;
    // Past years are kept per source version; the current year is always pulled again.
    if (y < thisYear && (await Bun.file(file).exists())) continue;
    const where = [`${s.date} >= '${y}-01-01T00:00:00' and ${s.date} < '${y + 1}-01-01T00:00:00'`, s.where].filter(Boolean).join(" and ");
    const body = await soql(s.id, {
      $select: `${s.area.join(",")}, ${s.agg ?? "count(*)"} as n`,
      $where: where,
      $group: s.area.join(","),
      $limit: "50000",
    });
    await Bun.write(file, body);
    await Bun.write(`${file}.sha256`, createHash("sha256").update(body).digest("hex") + "\n");
    log(`${s.dataset} ${y}: ${JSON.parse(new TextDecoder().decode(body)).length} groups`);
  }
  // Through when: the newest event in the current year, for the "through Nov 27" label.
  const last = JSON.parse(new TextDecoder().decode(await soql(s.id, { $select: `max(${s.date}) as d`, ...(s.where ? { $where: s.where } : {}) }))) as { d: string }[];
  await Bun.write(`${dir}/meta.json`, JSON.stringify({ updated, through: last[0]?.d?.slice(0, 10) ?? null, from: s.from }));
  await Bun.write(paths.raw("socrata", s.id, "latest.json"), JSON.stringify({ dir }));
  return dir;
}

export async function pullAll(only: string[] = []) {
  for (const s of EVENT_SOURCES) if (!only.length || only.includes(s.dataset)) await pullSource(s);
}
