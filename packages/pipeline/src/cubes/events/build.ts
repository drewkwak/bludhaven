// Yearly event counts per area (HPD violations and evictions by 2020 tract, 311 by ZIP) as count
// cubes, with class breaks and the citywide lane. Same C3 format as rent: values are counts ÷ scale.
import { CubeFlag } from "@bludhaven/schema";
import { paths } from "../../config";
import { q, withDuck, type Duck } from "../../duck";
import { BORO_COUNTY_SQL } from "../../io/fields";
import { log } from "../../log";
import { openStore, publishSet, readPubJson } from "../../publish/publish";
import { EVENT_SOURCES, type EventSource } from "../../sources/socrata/pull";
import { cellUnder, scaleFor } from "../cell";
import { niceBreaks, writeNominalCube } from "../write";

interface Plan {
  level: "tract" | "zip";
  vintage: 2010 | 2020 | "auto" | null;
  tiles: string;
  measure: string;
  sql: (raw: string) => string;
}

const PLANS: Record<string, Plan> = {
  hpd: { level: "tract", vintage: 2020, tiles: "tract-2020", measure: "violations",
    sql: (raw) => `SELECT y, ${BORO_COUNTY_SQL("b")} cty, ct, n FROM (SELECT y, boroid b, censustract ct, n::BIGINT n FROM ${raw})` },
  evictions: { level: "tract", vintage: 2010, tiles: "tract-2020", measure: "residential_evictions",
    sql: (raw) => `SELECT y, ${BORO_COUNTY_SQL("b")} cty, ct, n FROM (SELECT y, upper(borough) b, census_tract ct, n::BIGINT n FROM ${raw})` },
  affordable: { level: "tract", vintage: "auto", tiles: "tract-2020", measure: "affordable_units_started",
    sql: (raw) => `SELECT y, ${BORO_COUNTY_SQL("b")} cty, ct, n FROM (SELECT y, upper(borough) b, census_tract ct, coalesce(n::DOUBLE, 0)::BIGINT n FROM ${raw})` },
  dob: { level: "tract", vintage: "auto", tiles: "tract-2020", measure: "permits_issued",
    sql: (raw) => `SELECT y, ${BORO_COUNTY_SQL("b")} cty, CAST(ct AS VARCHAR) ct, n FROM (SELECT y, upper(borough) b, census_tract ct, n::BIGINT n FROM ${raw})` },
  "311": { level: "zip", vintage: 2020, tiles: "zip-2020", measure: "requests",
    sql: (raw) => `SELECT y, incident_zip geo_id, n::BIGINT n FROM ${raw}` },
};

async function buildOne(d: Duck, s: EventSource, store: ReturnType<typeof openStore>, geo: { ids: Record<string, string> }) {
  const plan = PLANS[s.dataset]!;
  const latest = (await Bun.file(paths.raw("socrata", s.id, "latest.json")).json()) as { dir: string };
  const meta = (await Bun.file(`${latest.dir}/meta.json`).json()) as { updated: string; through: string | null };
  const raw = `(SELECT *, CAST(regexp_extract(filename, '(\\d{4})\\.json$', 1) AS INT) y FROM read_json(${q(latest.dir + "/[0-9][0-9][0-9][0-9].json")}, filename=true, format='array'))`;
  const xw = q(paths.warehouse("xw", "xw_tract_2010_2020_hu.parquet"));
  const ids = (await readPubJson<string[]>(store, geo.ids[plan.tiles]!))!;
  let rows: { geo_id: string; y: number; n: number }[];
  let total = 0, matched = 0;
  let vintage = plan.vintage;
  if (plan.level === "tract" && vintage === "auto") {
    const rate = async (t: string) => {
      await d.run(`CREATE OR REPLACE TEMP TABLE valid AS SELECT DISTINCT ${t} g FROM read_parquet(${xw})`);
      const m = await d.one<{ ok: number }>(`WITH c AS (${plan.sql(raw)}) SELECT sum(n) FILTER (WHERE cty || lpad(ct || '00', 6, '0') IN (SELECT g FROM valid) OR cty || lpad(ct, 6, '0') IN (SELECT g FROM valid))::BIGINT ok FROM c`);
      return Number(m?.ok ?? 0);
    };
    vintage = (await rate("tract2020")) >= (await rate("tract2010")) ? 2020 : 2010;
  }
  if (plan.level === "tract") {
    const t = vintage === 2020 ? "tract2020" : "tract2010";
    await d.run(`CREATE OR REPLACE TEMP TABLE valid AS SELECT DISTINCT ${t} g FROM read_parquet(${xw})`);
    await d.run(`CREATE OR REPLACE TEMP TABLE ev AS
      WITH c AS (${plan.sql(raw)})
      SELECT y, n, CASE WHEN cty || lpad(ct || '00', 6, '0') IN (SELECT g FROM valid) THEN cty || lpad(ct || '00', 6, '0')
                        WHEN cty || lpad(ct, 6, '0') IN (SELECT g FROM valid) THEN cty || lpad(ct, 6, '0') END g
      FROM c WHERE cty IS NOT NULL`);
    const m = await d.one<{ t: number; ok: number }>(`SELECT sum(n)::BIGINT t, sum(n) FILTER (WHERE g IS NOT NULL)::BIGINT ok FROM ev`);
    total = Number(m?.t ?? 0);
    matched = Number(m?.ok ?? 0);
    rows = vintage === 2020
      ? await d.all(`SELECT g geo_id, y::INT AS y, sum(n)::BIGINT n FROM ev WHERE g IS NOT NULL GROUP BY ALL`)
      : await d.all(`WITH w AS (SELECT tract2010, tract2020, hu / sum(hu) OVER (PARTITION BY tract2010) share FROM read_parquet(${xw}) WHERE hu > 0)
          SELECT w.tract2020 geo_id, ev.y::INT AS y, round(sum(ev.n * w.share))::BIGINT n FROM ev JOIN w ON w.tract2010 = ev.g GROUP BY ALL`);
  } else {
    await d.run(`CREATE OR REPLACE TEMP TABLE valid AS SELECT unnest([${ids.map(q).join(",")}]) g`);
    await d.run(`CREATE OR REPLACE TEMP TABLE ev AS SELECT y, n, CASE WHEN geo_id IN (SELECT g FROM valid) THEN geo_id END g FROM (${plan.sql(raw)})`);
    const m = await d.one<{ t: number; ok: number }>(`SELECT sum(n)::BIGINT t, sum(n) FILTER (WHERE g IS NOT NULL)::BIGINT ok FROM ev`);
    total = Number(m?.t ?? 0);
    matched = Number(m?.ok ?? 0);
    rows = await d.all(`SELECT g geo_id, y::INT AS y, sum(n)::BIGINT n FROM ev WHERE g IS NOT NULL GROUP BY ALL`);
  }
  rows = rows.map((r) => ({ geo_id: r.geo_id, y: Number(r.y), n: Number(r.n) }));
  const idx = new Map(ids.map((id, i) => [id, i]));
  const years = [...new Set(rows.map((r) => r.y))].sort((a, b) => a - b);
  const sf = scaleFor(rows.map((r) => r.n));
  const cyear = years.map((year) => {
    const value = new Uint16Array(ids.length).fill(0);
    const moe = new Uint16Array(ids.length).fill(65535);
    const flags = new Uint8Array(ids.length).fill(vintage === 2010 ? CubeFlag.crosswalked : 0);
    for (const r of rows) if (r.y === year) {
      const i = idx.get(r.geo_id);
      if (i !== undefined) { const c = cellUnder(r.n, sf); value[i] = c.value; flags[i] = (flags[i] ?? 0) | c.flags; }
    }
    return { year, value, moe, flags };
  });
  const name = `${s.dataset}.${plan.level}.2020`;
  const { slices, series } = await writeNominalCube(store, { dir: `cubes/${s.dataset}`, name, nAreas: ids.length, years: cyear, withSlices: true });
  const thisYear = new Date().getFullYear();
  const lastFull = years.filter((y) => y < thisYear).at(-1)!;
  const breaks = niceBreaks(rows.filter((r) => r.y === lastFull && r.n > 0).map((r) => r.n));
  const city = years.map((y) => rows.filter((r) => r.y === y).reduce((a, r) => a + r.n, 0));
  const root = await readPubJson<{ datasets: Record<string, unknown> }>(store, "manifest.json");
  const v = await publishSet(store, {
    dataset: s.dataset,
    source_updated_at: { [s.id]: meta.updated },
    watermark: meta.updated,
    inputs: { [s.id]: latest.dir.replace(paths.raw(), "raw") },
    years: { [plan.level]: years },
    breaks: { [plan.level]: { amount: { count: breaks } } },
    cubes: {
      [name]: {
        source: s.id, level: plan.level, vintage: 2020, ids: geo.ids[plan.tiles]!, tiles: plan.tiles, measure: plan.measure, unit: "count",
        scale: sf.scale, slices, series, periods: Object.fromEntries(years.map((y) => [y, y === thisYear ? `${y} to date` : String(y)])),
        ...(vintage === 2010 ? { crosswalked_years: years } : {}),
      },
    },
    headline: { city: { years, values: city }, partialYear: thisYear, throughDate: meta.through, matchedShare: total ? Math.round((matched / total) * 1000) / 1000 : null },
    changes: {
      kind: "publish",
      summary: root?.datasets[s.dataset] ? `Counts refreshed through ${meta.through}` : `${s.name}, ${years[0]} to ${meta.through}, published`,
      rows: { added: rows.length, changed: 0, deleted: 0 },
    },
  });
  log(`${s.dataset}: tract vintage ${vintage}; ${rows.length} area-years, ${(matched / Math.max(1, total) * 100).toFixed(1)}% of counts placed, scale ${sf.scale}, breaks ${breaks.join(",")}; ${v}`);
}

export async function buildEvents(only: string[] = []) {
  const store = openStore();
  const root = (await readPubJson<{ datasets: { geo: { manifest: string } } }>(store, "manifest.json"))!;
  const geo = (await readPubJson<{ ids: Record<string, string> }>(store, root.datasets.geo.manifest))!;
  await withDuck(async (d) => {
    for (const s of EVENT_SOURCES) {
      if (only.length && !only.includes(s.dataset)) continue;
      if (!(await Bun.file(paths.raw("socrata", s.id, "latest.json")).exists())) {
        log(`${s.dataset}: not pulled yet, skipped`);
        continue;
      }
      await buildOne(d, s, store, geo);
    }
  });
}
