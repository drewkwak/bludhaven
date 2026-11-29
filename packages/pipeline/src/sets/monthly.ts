// Monthly counts for the city and each borough, per dataset, measure and category: the series behind
// "shootings in the Bronx this year vs last" and "what changed in NYC this month?".
//
// Read from the warehouse observations of every point dataset pulled by month. Boroughs are the sum
// of their NTAs (the NTA code's first two letters), so a dataset that only knows ZIPs has no
// borough lanes. Months are zero-filled from the dataset's first month to its last; `last_full`
// marks the last month reported in full, so a partial month at the end can be dropped.
import { createHash } from "node:crypto";
import { LAYER_INFO } from "@bludhaven/catalog";
import { paths } from "../config";
import { Duck, q } from "../duck";
import { log } from "../log";
import { lastFullMonth } from "../discover/scan";
import { hash8, openStore, publishDataset, PUB } from "../publish/publish";
import { TIER1_SOURCES } from "../sources/points/sources";

export const MONTHLY_BOROUGHS = ["BX", "BK", "MN", "QN", "SI"] as const;
/** Months at the end still filling in after the city total looks complete (sales close weeks to months after the deed). */
const SETTLE: Record<string, number> = { sales: 9 };

export interface Row { measure: string; g: string; ym: number; n: number }
export interface Series { label: string; city: number[]; borough: Partial<Record<(typeof MONTHLY_BOROUGHS)[number], number[]>> }

export const ymText = (ym: number) => `${Math.floor(ym / 12)}-${String((ym % 12) + 1).padStart(2, "0")}`;

/** One dataset's rows as zero-filled series over [m0, m1]: measure -> { city, borough }. */
export function seriesOf(rows: Row[], label: (measure: string) => string) {
  if (!rows.length) return null;
  const m0 = Math.min(...rows.map((r) => r.ym));
  const m1 = Math.max(...rows.map((r) => r.ym));
  const len = m1 - m0 + 1;
  const measures: Record<string, Series> = {};
  for (const r of rows) {
    const s = (measures[r.measure] ??= { label: label(r.measure), city: Array(len).fill(0), borough: {} });
    const lane = r.g === "nyc" ? s.city : (MONTHLY_BOROUGHS as readonly string[]).includes(r.g) ? (s.borough[r.g as (typeof MONTHLY_BOROUGHS)[number]] ??= Array(len).fill(0)) : null;
    if (lane) lane[r.ym - m0] = (lane[r.ym - m0] ?? 0) + r.n;
  }
  // A dataset without a city lane gets one from its boroughs.
  for (const s of Object.values(measures)) {
    if (s.city.some((v) => v)) continue;
    for (const b of Object.values(s.borough)) b.forEach((v, i) => (s.city[i] = (s.city[i] ?? 0) + v));
  }
  return { m0, m1, measures };
}

/** The last month in full: from the primary measure's city lane, less any settling months. */
export function lastFull(city: number[], m0: number, settle = 0) {
  return m0 + Math.max(0, lastFullMonth(city) - settle);
}

const J = (b: Uint8Array | undefined) => (b ? JSON.parse(new TextDecoder().decode(b)) : undefined);

export async function buildMonthly() {
  const store = openStore();
  const root = J(await store.get(PUB + "manifest.json")) as { datasets: Record<string, { manifest: string }> };
  const sources = TIER1_SOURCES.filter((s) => s.date && s.grain !== "year" && root.datasets[s.dataset]);
  const d = await Duck.open();
  const stamp = new Date().toISOString();
  const index: unknown[] = [];
  const body: Record<string, string> = {};
  try {
    for (const s of sources) {
      const dir = paths.warehouse("obs", `dataset=${s.dataset}`);
      let parts: string[] = [];
      try {
        parts = [...new Bun.Glob("*/data.parquet").scanSync(dir)].map((f) => `${dir}/${f}`);
      } catch {}
      if (!parts.length) continue;
      // NTAs of one vintage only, so a dataset published on both NTA maps is not counted twice.
      const rows = await d.all<Row>(`
        WITH ob AS (SELECT measure, geo_type, geo_vintage, geo_id, (year * 12 + month - 1)::INT ym, value
          FROM read_parquet([${parts.map(q).join(",")}], union_by_name = true)
          WHERE month IS NOT NULL AND unit = 'count' AND value IS NOT NULL AND geo_type IN ('nta', 'city')),
        v AS (SELECT max(geo_vintage) v FROM ob WHERE geo_type = 'nta')
        SELECT measure, CASE WHEN geo_type = 'city' THEN 'nyc' ELSE left(geo_id, 2) END g, ym, sum(value)::DOUBLE n
        FROM ob, v WHERE geo_type = 'city' OR geo_vintage IS NOT DISTINCT FROM v.v
        GROUP BY ALL`);
      const manifest = J(await store.get(PUB + root.datasets[s.dataset]!.manifest));
      const catLabel = new Map(((manifest?.headline?.categories ?? []) as { key: string; label: string }[]).map((c) => [c.key, c.label]));
      const name = (LAYER_INFO as Record<string, { name: string } | undefined>)[s.dataset]?.name ?? s.name;
      const built = seriesOf(rows.map((r) => ({ ...r, ym: Number(r.ym), n: Number(r.n) })), (m) => {
        const cat = m.includes(".") ? m.slice(m.indexOf(".") + 1) : undefined;
        return cat ? (catLabel.get(cat) ?? s.catLabels?.[cat] ?? cat) : name;
      });
      if (!built) continue;
      const primary = Object.keys(s.measures)[0]!;
      const city = built.measures[primary]?.city ?? Object.values(built.measures)[0]!.city;
      const full = lastFull(city, built.m0, SETTLE[s.dataset] ?? 0);
      const file = {
        v: 1,
        dataset: s.dataset,
        name,
        primary,
        watermark: manifest?.watermark ?? null,
        /** The last month reported in full ("YYYY-MM"); later months are still filling in. */
        last_full: ymText(full),
        months: Array.from({ length: built.m1 - built.m0 + 1 }, (_, i) => ymText(built.m0 + i)),
        measures: built.measures,
      };
      body[s.dataset] = JSON.stringify(file);
      index.push({ dataset: s.dataset, name, primary, from: ymText(built.m0), to: ymText(built.m1), last_full: file.last_full, measures: Object.keys(built.measures) });
    }
  } finally {
    d.close();
  }
  const base = `monthly/${hash8(createHash("sha256").update(Object.values(body).join("\n")).digest("hex"))}/`;
  for (const [ds, b] of Object.entries(body)) await store.put(`${PUB}${base}ds/${ds}.json`, b, "application/json");
  await store.put(`${PUB}${base}index.json`, JSON.stringify({ v: 1, built_at: stamp, boroughs: MONTHLY_BOROUGHS, datasets: index }), "application/json");
  const v = await publishDataset(store, {
    dataset: "monthly",
    refreshed_at: stamp,
    source_updated_at: {},
    watermark: null,
    inputs: { obs: "warehouse/obs" },
    years: {},
    breaks: {},
    cubes: {},
    files: { index: `${base}index.json`, ds: `${base}ds/` },
    headline: { datasets: index.length },
    changes: { kind: "publish", summary: `Monthly counts for the city and boroughs across ${index.length} datasets` },
  });
  log(`monthly: ${index.length} datasets; ${v}`);
}
