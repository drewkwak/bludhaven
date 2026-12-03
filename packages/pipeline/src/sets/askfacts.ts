// The tables Ask's analysis recipes read (ADR 0039): every residential lot with three homes or more,
// with its neighborhood, size and era, and each building measure counted over the last four
// 12-month windows; plus neighborhood counts from the monthly place panel for the measures that
// have no building lane (rats found by inspectors, crime, crashes, sales).
//
// Read from the lot warehouse that buildings:build writes (with each lot's 2020 tract) and the panel
// that discover writes, so it runs after both. Counts per lot are what the building files already publish, summed by year;
// no address, owner or person's name is in these files.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";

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
import { Duck, q } from "../duck";
import { log } from "../log";
import { MEASURE_SQL } from "../lots/peers";
import { lastFullMonth } from "../discover/scan";
import { openStore, publishDataset, PUB } from "../publish/publish";

const J = <T>(b: Uint8Array | undefined): T | undefined =>
  b ? (JSON.parse(new TextDecoder().decode(b)) as T) : undefined;

/** A count over 65,534 in a year is stored as the cap (none come close; the largest lots log a few thousand). */
const CAP = NONE16 - 1;

/** The measure key as published: the category part slugged, as the lot standouts do. */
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
  const d = await Duck.open();
  try {
    const store = openStore();
    // Each lot's neighborhood from its 2020 tract (PLUTO's), through the published places file.
    const root = J<{ datasets: Record<string, { manifest: string }> }>(await store.get(PUB + "manifest.json"));
    const geo = root?.datasets.geo
      ? J<{ files: { places?: string } }>(await store.get(PUB + root.datasets.geo.manifest))
      : undefined;
    const places = geo?.files.places
      ? J<{ tract: Record<string, [string, string, ...unknown[]]> }>(await store.get(PUB + geo.files.places))
      : undefined;
    if (!places) throw new Error("askfacts: the geo places file is not published; run geo:build first");
    const hasTract = (await d.all<{ column_name: string }>(`DESCRIBE SELECT * FROM read_parquet(${q(facts)})`)).some(
      (c) => c.column_name === "t",
    );
    if (!hasTract) throw new Error("askfacts: the lot warehouse has no tract column; rerun buildings:build");
    await d.run(
      `CREATE TEMP TABLE tn AS SELECT * FROM (VALUES ${Object.entries(places.tract)
        .map(([t, p]) => `(${q(t)}, ${q(p[1])})`)
        .join(",")}) v(t, nta)`,
    );
    await d.run(`CREATE TEMP TABLE lots AS
      SELECT f.bbl, CAST(f.boro AS INT) boro, least(coalesce(f.u, 0), ${CAP}) homes,
        CASE WHEN f.y IS NULL OR f.y = 0 THEN 0 WHEN f.y < 1940 THEN 1 WHEN f.y < 1980 THEN 2 ELSE 3 END era,
        CASE WHEN f.y BETWEEN 1700 AND year(current_date) THEN CAST(f.y AS INT) ELSE 0 END built, tn.nta
      FROM read_parquet(${q(facts)}) f LEFT JOIN tn USING (t)
      WHERE coalesce(f.u, 0) >= 3 AND regexp_matches(f.bbl, '^[1-5]\\d{9}$') ORDER BY f.bbl`);
    // A lot without a tract takes its block's most common neighborhood.
    await d.run(`UPDATE lots SET nta = x.nta FROM (SELECT substr(bbl, 1, 6) blk, mode(nta) nta FROM lots WHERE nta IS NOT NULL GROUP BY 1) x
      WHERE lots.nta IS NULL AND substr(lots.bbl, 1, 6) = x.blk`);
    await d.run(`CREATE TEMP TABLE idx AS SELECT bbl, (row_number() OVER (ORDER BY bbl) - 1)::INT i FROM lots`);
    const rows = await d.all<{
      bbl: string;
      boro: number;
      homes: number;
      era: number;
      built: number;
      nta: string | null;
    }>(`SELECT bbl, boro, homes, era, built, nta FROM lots ORDER BY bbl`);
    const n = rows.length;
    const ntas = [...new Set(rows.map((r) => r.nta).filter((x): x is string => !!x))].sort();
    const ntaIx = new Map(ntas.map((x, i) => [x, i]));
    const last = Number((await d.one<{ m: number }>(`SELECT max(m) m FROM read_parquet(${q(events)})`))?.m ?? 0);
    const first = last - 12 * ASKFACTS_WINDOWS + 1;
    // Monthly city totals per measure, to find each one's last full month.
    const monthly = await d.all<{ k: string; m: number; n: number }>(`
      WITH ev AS (SELECT * FROM read_parquet(${q(events)}) WHERE m >= ${first}),
      ms AS (SELECT ${SLUG_SQL("key")} k, m, n FROM (${MEASURE_SQL("ev")}))
      SELECT k, m, sum(n)::BIGINT n FROM ms GROUP BY ALL`);
    const lastOf = (k: string, rows: { k: string; m: number; n: number }[], m0: number, m1: number) => {
      const city = Array<number>(m1 - m0 + 1).fill(0);
      for (const r of rows) if (r.k === k && r.m >= m0 && r.m <= m1) city[r.m - m0]! += Number(r.n);
      return m0 + lastFullMonth(city);
    };
    const windows = Object.fromEntries(
      LOT_MEASURES.map((k) => [k, windowsEnding(lastOf(k, monthly, first, last))]),
    ) as Record<LotMeasure, [number, number][]>;

    const lotsHeader: LotsHeader = { v: 2, n, windows, ntas, measures: [...LOT_MEASURES], as_of: ymOf(last) };
    const cols = {
      bbl: new Uint32Array(n),
      boro: new Uint8Array(n),
      era: new Uint8Array(n),
      nta: new Uint16Array(n).fill(NONE16),
      homes: new Uint16Array(n),
      built: new Uint16Array(n),
    };
    rows.forEach((r, i) => {
      cols.bbl[i] = Number(r.bbl.slice(1));
      cols.boro[i] = Number(r.boro);
      cols.era[i] = Number(r.era);
      cols.homes[i] = Number(r.homes);
      cols.built[i] = Number(r.built);
      if (r.nta) cols.nta[i] = ntaIx.get(r.nta)!;
    });
    const files: { rel: string; body: Uint8Array | string }[] = [
      { rel: "lots.bin", body: encodeLots(lotsHeader, cols) },
    ];

    // Each measure, per window: one SQL pass, each measure counted back from its own last full month.
    const ends = LOT_MEASURES.map((k) => `(${q(k)}, ${windows[k][0]![1]})`).join(",");
    const counts = await d.all<{ k: string; i: number; w: number; n: number }>(`
      WITH ev AS (SELECT * FROM read_parquet(${q(events)}) WHERE m >= ${first - 12}),
      ends AS (SELECT * FROM (VALUES ${ends}) v(k, last)),
      ms AS (SELECT ${SLUG_SQL("key")} k, bbl, m, n FROM (${MEASURE_SQL("ev")}))
      SELECT ms.k, idx.i, ((ends.last - ms.m) // 12)::INT w, sum(ms.n)::BIGINT n FROM ms JOIN ends USING (k) JOIN idx USING (bbl)
      WHERE ms.m <= ends.last AND ms.m > ends.last - ${12 * ASKFACTS_WINDOWS} GROUP BY ALL`);
    const byKey = new Map<LotMeasure, Uint16Array[]>(
      LOT_MEASURES.map((k) => [k, Array.from({ length: ASKFACTS_WINDOWS }, () => new Uint16Array(n))]),
    );
    for (const c of counts) {
      const ws = byKey.get(c.k as LotMeasure);
      if (ws && c.w >= 0 && c.w < ASKFACTS_WINDOWS) ws[c.w]![c.i] = Math.min(CAP, Number(c.n));
    }
    const totals: Record<string, number> = {};
    for (const [k, ws] of byKey) {
      files.push({ rel: `m/${k}.bin`, body: encodeMeasure(ws) });
      totals[k] = ws[0]!.reduce((s, v) => s + v, 0);
    }

    // Neighborhood counts from the monthly panel, when discover has written it.
    const panel = paths.warehouse("panel", "month.parquet");
    const areas: AreasFile = { v: 1, homes: {}, counts: {}, as_of: "" };
    if (existsSync(panel)) {
      const M = `(year * 12 + month - 1 - 24000)`;
      const pLast = Number(
        (await d.one<{ m: number }>(`SELECT max(${M}) m FROM read_parquet(${q(panel)}) WHERE geo_type = 'nta'`))?.m ??
          0,
      );
      const pFirst = pLast - 12 * ASKFACTS_WINDOWS + 1;
      areas.as_of = ymOf(pLast);
      for (const r of await d.all<{ g: string; u: number }>(
        `SELECT geo_id g, max(units) u FROM read_parquet(${q(panel)}) WHERE geo_type = 'nta' AND units > 0 GROUP BY 1`,
      ))
        areas.homes[r.g] = Math.round(Number(r.u));
      for (const [key, spec] of Object.entries(AREA_MEASURES) as [AreaMeasure, (typeof AREA_MEASURES)[AreaMeasure]][]) {
        const rows = await d.all<{ g: string; m: number; n: number }>(`
          SELECT geo_id g, ${M}::INT m, sum(n) n FROM read_parquet(${q(panel)})
          WHERE geo_type = 'nta' AND dataset = ${q(spec.dataset)} AND measure IN (${spec.measures.map(q).join(",")}) AND ${M} BETWEEN ${pFirst - 12} AND ${pLast} GROUP BY ALL`);
        if (!rows.length) continue;
        const end = lastOf(
          key,
          rows.map((r) => ({ k: key, m: Number(r.m), n: Number(r.n) })),
          pFirst - 12,
          pLast,
        );
        const nta: Record<string, number[]> = {};
        for (const r of rows) {
          const w = Math.floor((end - Number(r.m)) / 12);
          if (Number(r.m) <= end && w < ASKFACTS_WINDOWS)
            (nta[r.g] ??= Array<number>(ASKFACTS_WINDOWS).fill(0))[w]! += Math.round(Number(r.n));
        }
        areas.counts[key] = { windows: windowsEnding(end), nta };
      }
    } else log("askfacts: no monthly panel (run discover); neighborhood counts left empty");
    files.push({ rel: "areas.json", body: JSON.stringify(areas) });

    const h = createHash("sha256");
    for (const f of files) h.update(f.rel).update(f.body);
    const set = h.digest("hex").slice(0, 8);
    const base = `askfacts/${set}/`;
    for (const f of files) if (!(await store.exists(PUB + base + f.rel))) await store.put(PUB + base + f.rel, f.body);
    const homes = rows.reduce((s, r) => s + Number(r.homes), 0);
    const v = await publishDataset(store, {
      dataset: "askfacts",
      refreshed_at: new Date().toISOString(),
      source_updated_at: { lots: ymOf(last), ...(areas.as_of ? { panel: areas.as_of } : {}) },
      watermark: null,
      inputs: { lots: "warehouse/lots", panel: "warehouse/panel/month.parquet", places: geo!.files.places! },
      years: {},
      breaks: {},
      cubes: {},
      files: { lots: `${base}lots.bin`, measures: `${base}m/`, areas: `${base}areas.json` },
      headline: {
        lots: n,
        homes,
        ntas: ntas.length,
        unplaced: rows.filter((r) => !r.nta).length,
        area_measures: Object.keys(areas.counts).length,
        ...Object.fromEntries(Object.entries(totals).map(([k, t]) => [`last_year.${k}`, t])),
      },
      changes: {
        kind: "publish",
        summary: `Ask recipe tables: ${n.toLocaleString("en-US")} buildings, ${LOT_MEASURES.length} building measures, ${Object.keys(areas.counts).length} neighborhood measures, through ${ymOf(last)}`,
      },
    });
    log(
      `askfacts: ${n.toLocaleString()} lots (${rows.filter((r) => !r.nta).length} without a neighborhood), windows ending ${ymOf(last)}; ${v}`,
    );
  } finally {
    d.close();
  }
}
