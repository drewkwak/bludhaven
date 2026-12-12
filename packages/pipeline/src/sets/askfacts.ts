// Monthly place panel (sets:panel) and Ask recipe tables (sets:askfacts, ADR 0039):
// - buildPanel: builds warehouse/panel/month.parquet from Tier 1 monthly point observations.
// - buildAskFacts: every residential lot (3+ homes) with its neighborhood, size, era, and 4 trailing
//   12-month windows per measure, plus neighborhood counts from the monthly panel.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import {
  AREA_MEASURES,
  ASKFACTS_WINDOWS,
  encodeLots,
  encodeMeasure,
  LOT_MEASURES,
  NONE16,
  ymOf,
  type AreasFile,
  type AreaMeasure,
  type LotMeasure,
  type LotsHeader,
} from "@bludhaven/schema";
import { paths } from "../config";
import { q, withDuck } from "../duck";
import { log } from "../log";
import { MEASURE_SQL } from "../lots/peers";
import { openStore, PUB, publishSet, readPubJson } from "../publish/publish";
import { TIER1_SOURCES } from "../sources/points/sources";
import { lastFullMonth } from "../stats";

/** Datasets included in the monthly place panel (Tier 1 event datasets). */
export const PANEL = [
  "nypd", "shootings", "arrests", "collisions", "311x", "hpdcomplaints", "litigations",
  "dobviol", "dobcomplaints", "ecb", "dobfilings", "dobbispermits", "dobbisjobs",
  "restaurants", "rodents", "bedbugs", "sales", "dcwp", "dcwpinsp", "liquor", "cannabis",
];
const PANEL_SOURCES = TIER1_SOURCES.filter((s) => PANEL.includes(s.dataset));

export async function buildPanel() {
  return withDuck(async (d) => {
    const files = PANEL.concat("pluto")
      .map((ds) => paths.warehouse("obs", `dataset=${ds}`))
      .flatMap((dir) => { try { return [...new Bun.Glob("*/data.parquet").scanSync(dir)].map((f) => `${dir}/${f}`); } catch { return []; } });
    const pluto = files.find((f) => f.includes("dataset=pluto/"));
    const obs = files.filter((f) => f !== pluto);
    if (!obs.length) { log("panel: no monthly observations yet; run points:cubes first"); return false; }
    await mkdir(paths.work("duck-tmp"), { recursive: true });
    await d.run(`SET temp_directory = ${q(paths.work("duck-tmp"))}; SET preserve_insertion_order = false;`);
    const monthly = new Set(PANEL_SOURCES.filter((s) => s.date && s.grain !== "year").map((s) => s.dataset));
    await d.run(`CREATE OR REPLACE TEMP TABLE ob AS SELECT dataset, measure, geo_type, geo_id, (year * 12 + month - 1)::INT ym, sum(value) value
      FROM read_parquet([${obs.map(q).join(",")}], union_by_name = true)
      WHERE month IS NOT NULL AND unit = 'count' AND value IS NOT NULL AND geo_type IN ('nta', 'zip', 'city')
        AND dataset IN (${[...monthly].map(q).join(",") || "''"})
      GROUP BY ALL`);
    await d.run(
      pluto
        ? `CREATE OR REPLACE TEMP TABLE homes AS SELECT geo_type, geo_id, arg_max(value, year) units FROM read_parquet(${q(pluto)}) WHERE measure = 'units_res' AND geo_type IN ('nta', 'zip') GROUP BY ALL`
        : `CREATE OR REPLACE TEMP TABLE homes (geo_type VARCHAR, geo_id VARCHAR, units DOUBLE)`,
    );
    await mkdir(paths.warehouse("panel"), { recursive: true });
    const out = paths.warehouse("panel", "month.parquet");
    await d.run(`CREATE OR REPLACE TEMP TABLE city AS SELECT dataset, measure, ym, value FROM ob WHERE geo_type = 'city'`);
    await d.run(`CREATE OR REPLACE TEMP TABLE grid AS
      WITH span AS (SELECT dataset, min(ym) lo, max(ym) hi FROM ob GROUP BY 1),
        places AS (SELECT DISTINCT dataset, measure, geo_type, geo_id FROM ob WHERE geo_type <> 'city')
      SELECT p.*, unnest(range(s.lo, s.hi + 1)) ym FROM places p JOIN span s USING (dataset)`);
    await d.run(`COPY (
      SELECT g.dataset, g.measure, g.geo_type, g.geo_id, (g.ym // 12)::SMALLINT "year", (g.ym % 12 + 1)::TINYINT "month",
        coalesce(o.value, 0) n, coalesce(c.value, 0) city_n, h.units
      FROM grid g LEFT JOIN ob o USING (dataset, measure, geo_type, geo_id, ym)
      LEFT JOIN city c USING (dataset, measure, ym) LEFT JOIN homes h USING (geo_type, geo_id)
    ) TO ${q(out)} (FORMAT parquet, COMPRESSION zstd)`);
    await d.run(`DROP TABLE ob; DROP TABLE grid; DROP TABLE city; CREATE OR REPLACE TEMP VIEW panel AS SELECT *, ("year" * 12 + "month" - 1)::INT ym FROM read_parquet(${q(out)})`);
    const n = await d.one<{ n: number; s: number }>(`SELECT count(*)::INT n, count(DISTINCT dataset)::INT s FROM panel`);
    log(`panel: ${n?.n.toLocaleString()} place-months across ${n?.s} datasets`);
    return true;
  });
}

const CAP = NONE16 - 1;
const SLUG_SQL = (k: string) =>
  `CASE WHEN ${k} LIKE 'hpdcomp.%' THEN 'hpdcomp.' || trim(regexp_replace(lower(substr(${k}, 9)), '[^a-z0-9]+', '-', 'g'), '-') ELSE ${k} END`;

/** Trailing 12-month windows ending at `last`, newest first. */
export const windowsEnding = (last: number, k = ASKFACTS_WINDOWS): [number, number][] =>
  Array.from({ length: k }, (_, i) => [last - 12 * (i + 1) + 1, last - 12 * i] as [number, number]);

export async function buildAskFacts() {
  const facts = paths.warehouse("lots", "facts.parquet");
  const events = paths.warehouse("lots", "events.parquet");
  for (const f of [facts, events])
    if (!existsSync(f)) throw new Error(`askfacts: ${f} is missing; run buildings:build first`);
  await withDuck(async (d) => {
    const store = openStore();
    const root = await readPubJson<{ datasets: Record<string, { manifest: string }> }>(store, "manifest.json");
    const geo = root?.datasets.geo ? await readPubJson<{ files: { places?: string } }>(store, root.datasets.geo.manifest) : undefined;
    const places = geo?.files.places ? await readPubJson<{ tract: Record<string, [string, string, ...unknown[]]> }>(store, geo.files.places) : undefined;
    if (!places) throw new Error("askfacts: the geo places file is not published; run geo:build first");
    const hasTract = (await d.all<{ column_name: string }>(`DESCRIBE SELECT * FROM read_parquet(${q(facts)})`)).some((c) => c.column_name === "t");
    if (!hasTract) throw new Error("askfacts: the lot warehouse has no tract column; rerun buildings:build");
    await d.run(`CREATE TEMP TABLE tn AS SELECT * FROM (VALUES ${Object.entries(places.tract).map(([t, p]) => `(${q(t)}, ${q(p[1])})`).join(",")}) v(t, nta)`);
    await d.run(`CREATE TEMP TABLE lots AS
      SELECT f.bbl, CAST(f.boro AS INT) boro, least(coalesce(f.u, 0), ${CAP}) homes,
        CASE WHEN f.y IS NULL OR f.y = 0 THEN 0 WHEN f.y < 1940 THEN 1 WHEN f.y < 1980 THEN 2 ELSE 3 END era,
        CASE WHEN f.y BETWEEN 1700 AND year(current_date) THEN CAST(f.y AS INT) ELSE 0 END built, tn.nta
      FROM read_parquet(${q(facts)}) f LEFT JOIN tn USING (t)
      WHERE coalesce(f.u, 0) >= 3 AND regexp_matches(f.bbl, '^[1-5]\\d{9}$') ORDER BY f.bbl`);
    await d.run(`UPDATE lots SET nta = x.nta FROM (SELECT substr(bbl, 1, 6) blk, mode(nta) nta FROM lots WHERE nta IS NOT NULL GROUP BY 1) x
      WHERE lots.nta IS NULL AND substr(lots.bbl, 1, 6) = x.blk`);
    await d.run(`CREATE TEMP TABLE idx AS SELECT bbl, (row_number() OVER (ORDER BY bbl) - 1)::INT i FROM lots`);
    const rows = await d.all<{ bbl: string; boro: number; homes: number; era: number; built: number; nta: string | null }>(`SELECT bbl, boro, homes, era, built, nta FROM lots ORDER BY bbl`);
    const n = rows.length;
    const ntas = [...new Set(rows.map((r) => r.nta).filter((x): x is string => !!x))].sort();
    const ntaIx = new Map(ntas.map((x, i) => [x, i]));
    const last = Number((await d.one<{ m: number }>(`SELECT max(m) m FROM read_parquet(${q(events)})`))?.m ?? 0);
    const first = last - 12 * ASKFACTS_WINDOWS + 1;
    const monthly = await d.all<{ k: string; m: number; n: number }>(`
      WITH ev AS (SELECT * FROM read_parquet(${q(events)}) WHERE m >= ${first}),
      ms AS (SELECT ${SLUG_SQL("key")} k, m, n FROM (${MEASURE_SQL("ev")}))
      SELECT k, m, sum(n)::BIGINT n FROM ms GROUP BY ALL`);
    const lastOf = (k: string, rs: { k: string; m: number; n: number }[], m0: number, m1: number) => {
      const city = Array<number>(m1 - m0 + 1).fill(0);
      for (const r of rs) if (r.k === k && r.m >= m0 && r.m <= m1) city[r.m - m0]! += Number(r.n);
      return m0 + lastFullMonth(city);
    };
    const windows = Object.fromEntries(LOT_MEASURES.map((k) => [k, windowsEnding(lastOf(k, monthly, first, last))])) as Record<LotMeasure, [number, number][]>;

    const lotsHeader: LotsHeader = { v: 2, n, windows, ntas, measures: [...LOT_MEASURES], as_of: ymOf(last) };
    const cols = { bbl: new Uint32Array(n), boro: new Uint8Array(n), era: new Uint8Array(n), nta: new Uint16Array(n).fill(NONE16), homes: new Uint16Array(n), built: new Uint16Array(n) };
    rows.forEach((r, i) => {
      cols.bbl[i] = Number(r.bbl.slice(1)); cols.boro[i] = Number(r.boro); cols.era[i] = Number(r.era);
      cols.homes[i] = Number(r.homes); cols.built[i] = Number(r.built);
      if (r.nta) cols.nta[i] = ntaIx.get(r.nta)!;
    });
    const files: { rel: string; body: Uint8Array | string }[] = [{ rel: "lots.bin", body: encodeLots(lotsHeader, cols) }];

    const ends = LOT_MEASURES.map((k) => `(${q(k)}, ${windows[k][0]![1]})`).join(",");
    const counts = await d.all<{ k: string; i: number; w: number; n: number }>(`
      WITH ev AS (SELECT * FROM read_parquet(${q(events)}) WHERE m >= ${first - 12}),
      ends AS (SELECT * FROM (VALUES ${ends}) v(k, last)),
      ms AS (SELECT ${SLUG_SQL("key")} k, bbl, m, n FROM (${MEASURE_SQL("ev")}))
      SELECT ms.k, idx.i, ((ends.last - ms.m) // 12)::INT w, sum(ms.n)::BIGINT n FROM ms JOIN ends USING (k) JOIN idx USING (bbl)
      WHERE ms.m <= ends.last AND ms.m > ends.last - ${12 * ASKFACTS_WINDOWS} GROUP BY ALL`);
    const byKey = new Map<LotMeasure, Uint16Array[]>(LOT_MEASURES.map((k) => [k, Array.from({ length: ASKFACTS_WINDOWS }, () => new Uint16Array(n))]));
    for (const c of counts) {
      const ws = byKey.get(c.k as LotMeasure);
      if (ws && c.w >= 0 && c.w < ASKFACTS_WINDOWS) ws[c.w]![c.i] = Math.min(CAP, Number(c.n));
    }
    const totals: Record<string, number> = {};
    for (const [k, ws] of byKey) {
      files.push({ rel: `m/${k}.bin`, body: encodeMeasure(ws) });
      totals[k] = ws[0]!.reduce((s, v) => s + v, 0);
    }

    const panel = paths.warehouse("panel", "month.parquet");
    const areas: AreasFile = { v: 1, homes: {}, counts: {}, as_of: "" };
    if (existsSync(panel)) {
      const M = `(year * 12 + month - 1 - 24000)`;
      const pLast = Number((await d.one<{ m: number }>(`SELECT max(${M}) m FROM read_parquet(${q(panel)}) WHERE geo_type = 'nta'`))?.m ?? 0);
      const pFirst = pLast - 12 * ASKFACTS_WINDOWS + 1;
      areas.as_of = ymOf(pLast);
      for (const r of await d.all<{ g: string; u: number }>(`SELECT geo_id g, max(units) u FROM read_parquet(${q(panel)}) WHERE geo_type = 'nta' AND units > 0 GROUP BY 1`))
        areas.homes[r.g] = Math.round(Number(r.u));
      for (const [key, spec] of Object.entries(AREA_MEASURES) as [AreaMeasure, (typeof AREA_MEASURES)[AreaMeasure]][]) {
        const rs = await d.all<{ g: string; m: number; n: number }>(`
          SELECT geo_id g, ${M}::INT m, sum(n) n FROM read_parquet(${q(panel)})
          WHERE geo_type = 'nta' AND dataset = ${q(spec.dataset)} AND measure IN (${spec.measures.map(q).join(",")}) AND ${M} BETWEEN ${pFirst - 12} AND ${pLast} GROUP BY ALL`);
        if (!rs.length) continue;
        const end = lastOf(key, rs.map((r) => ({ k: key, m: Number(r.m), n: Number(r.n) })), pFirst - 12, pLast);
        const nta: Record<string, number[]> = {};
        for (const r of rs) {
          const w = Math.floor((end - Number(r.m)) / 12);
          if (Number(r.m) <= end && w < ASKFACTS_WINDOWS) (nta[r.g] ??= Array<number>(ASKFACTS_WINDOWS).fill(0))[w]! += Math.round(Number(r.n));
        }
        areas.counts[key] = { windows: windowsEnding(end), nta };
      }
    } else log("askfacts: no monthly panel (run sets:panel); neighborhood counts left empty");
    files.push({ rel: "areas.json", body: JSON.stringify(areas) });

    const h = createHash("sha256");
    for (const f of files) h.update(f.rel).update(f.body);
    const base = `askfacts/${h.digest("hex").slice(0, 8)}/`;
    for (const f of files) if (!(await store.exists(PUB + base + f.rel))) await store.put(PUB + base + f.rel, f.body);
    const homes = rows.reduce((s, r) => s + Number(r.homes), 0);
    const v = await publishSet(store, {
      dataset: "askfacts",
      source_updated_at: { lots: ymOf(last), ...(areas.as_of ? { panel: areas.as_of } : {}) },
      inputs: { lots: "warehouse/lots", panel: "warehouse/panel/month.parquet", places: geo!.files.places! },
      files: { lots: `${base}lots.bin`, measures: `${base}m/`, areas: `${base}areas.json` },
      headline: {
        lots: n, homes, ntas: ntas.length, unplaced: rows.filter((r) => !r.nta).length,
        area_measures: Object.keys(areas.counts).length,
        ...Object.fromEntries(Object.entries(totals).map(([k, t]) => [`last_year.${k}`, t])),
      },
      changes: {
        kind: "publish",
        summary: `Ask recipe tables: ${n.toLocaleString("en-US")} buildings, ${LOT_MEASURES.length} building measures, ${Object.keys(areas.counts).length} neighborhood measures, through ${ymOf(last)}`,
      },
    });
    log(`askfacts: ${n.toLocaleString()} lots (${rows.filter((r) => !r.nta).length} without a neighborhood), windows ending ${ymOf(last)}; ${v}`);
  });
}
