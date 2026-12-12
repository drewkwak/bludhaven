// W3.A: every number the rent UI shows, pre-computed. Slices and series (C3) for each level and
// dollar basis, class breaks for each lens, place profiles, and the citywide headline for /.
//
// Inflation: CPI-U New York area, all items or rent of primary residence, with the latest full
// year as the base. ACS 5-year values are in their end year's dollars; Furman's are already 2025
// dollars. Each value is adjusted exactly once, here.
import { BASES, CubeFlag, QUALITY_VERSION, span, toU16, type Basis, type CubeEntry } from "@bludhaven/schema";
import { paths } from "../../config";
import { q, withDuck, type Duck } from "../../duck";
import { log } from "../../log";
import { openStore, PUB, publishSet, readPubJson } from "../../publish/publish";
import type { Store } from "../../publish/store";
import { niceBreaks, quantile, writeBasisCubes } from "../write";

const obs = (source: string) => q(paths.warehouse("obs", "dataset=rent", `source=${source}`, "*", "*.parquet"));
const xw = (f: string) => q(paths.warehouse("xw", `${f}.parquet`));

interface Row {
  geo_id: string;
  year: number;
  value: number | null;
  moe: number | null;
  top: boolean;
  xw: boolean;
  period: string;
}

type CPI = Record<Basis, Map<number, number>>;

async function loadCpi(d: Duck) {
  const rows = await d.all<{ series: string; year: number; value: number; months: number }>(
    `SELECT * FROM read_parquet(${q(paths.warehouse("ref", "cpi.parquet"))})`,
  );
  // The latest year with at least 11 months (BLS skipped October 2025 everywhere).
  const base = Math.max(...rows.filter((r) => r.series === "all" && r.months >= 11).map((r) => r.year));
  const cpi: CPI = { "real-all": new Map(), "real-rent": new Map(), nominal: new Map() };
  for (const r of rows) cpi[r.series === "all" ? "real-all" : "real-rent"].set(r.year, r.value);
  return { base, cpi };
}

const factor = (cpi: CPI, basis: Basis, base: number, dollarYear: number) => {
  if (basis === "nominal") return 1;
  const a = cpi[basis].get(base);
  const b = cpi[basis].get(dollarYear);
  if (!a || !b) throw new Error(`no CPI for ${basis} ${dollarYear}`);
  return a / b;
};

/** Tract values on 2020 boundaries: native from 2020, crosswalked by housing units before. */
async function tractRows(d: Duck): Promise<Row[]> {
  return d.all<Row>(`
    WITH a10 AS (SELECT geo_id, year, value, moe, list_contains(flags,'top_coded') top, period FROM read_parquet(${obs("acs5")}) WHERE geo_type='tract' AND geo_vintage=2010),
    a20 AS (SELECT geo_id, year, value, moe, list_contains(flags,'top_coded') top, period FROM read_parquet(${obs("acs5")}) WHERE geo_type='tract' AND geo_vintage=2020),
    a00 AS (
      SELECT geo_id, year, value, moe, list_contains(flags,'top_coded') top, period FROM read_parquet(${obs("acs5")}) WHERE geo_type='tract' AND geo_vintage=2000
      UNION ALL SELECT geo_id, year, value, moe, list_contains(flags,'top_coded') top, period FROM read_parquet(${obs("sf3_2000")}) WHERE geo_type='tract'),
    w10 AS (SELECT tract2010 f, tract2020 t, hu w FROM read_parquet(${xw("xw_tract_2010_2020_hu")}) WHERE hu > 0),
    w00 AS (SELECT GEOID00 f, GEOID10 t, HU10PT w FROM read_parquet(${xw("xw_tract_2000_2010")}) WHERE HU10PT > 0),
    -- 2000 boundaries -> 2010, then 2010 -> 2020, both weighted by housing units.
    on10 AS (SELECT w00.t geo_id, a00.year, a00.period, sum(w00.w*a00.value)/sum(w00.w) value, sum(w00.w*a00.moe)/nullif(sum(w00.w) filter (where a00.moe is not null),0) moe,
               sum(w00.w) filter (where a00.top) > 0.5*sum(w00.w) top
             FROM a00 JOIN w00 ON w00.f = a00.geo_id WHERE a00.value IS NOT NULL GROUP BY ALL),
    pre AS (SELECT * FROM a10 UNION ALL SELECT geo_id, year, value, moe, top, period FROM on10),
    x AS (SELECT w10.t geo_id, pre.year, pre.period, sum(w10.w*pre.value)/sum(w10.w) value,
             sum(w10.w*pre.moe) filter (where pre.moe is not null)/nullif(sum(w10.w) filter (where pre.moe is not null),0) moe,
             sum(w10.w) filter (where pre.top) > 0.5*sum(w10.w) top
          FROM pre JOIN w10 ON w10.f = pre.geo_id WHERE pre.value IS NOT NULL GROUP BY ALL)
    SELECT geo_id, year::INT AS year, value, moe, top, true xw, period FROM x
    UNION ALL SELECT geo_id, year::INT AS year, value, moe, top, false, period FROM a20
    ORDER BY year, geo_id`);
}

/** Cubes for one level: a slice per year and basis, a series per basis. */
async function writeCubes(
  store: Store, name: string, ids: string[], rows: Row[], cpi: CPI, base: number,
  dollarYearOf: (r: Row) => number,
) {
  const idx = new Map(ids.map((id, i) => [id, i]));
  const years = [...new Set(rows.map((r) => r.year))].sort((a, b) => a - b);
  const byYear = new Map(years.map((y) => [y, rows.filter((r) => r.year === y)]));
  const periods: Record<string, string> = {};
  let unmatched = 0;
  const { slices, series } = await writeBasisCubes(store, { dir: "cubes/rent", name, nAreas: ids.length, baseYear: base }, (basis) =>
    years.map((year) => {
      const value = new Uint16Array(ids.length).fill(65535);
      const moe = new Uint16Array(ids.length).fill(65535);
      const flags = new Uint8Array(ids.length).fill(CubeFlag.noEstimate);
      for (const r of byYear.get(year)!) {
        const i = idx.get(r.geo_id);
        if (i === undefined) { unmatched++; continue; }
        periods[year] = r.period.replace(/^(\d{4})-\d{2}(\d{2})$/, "$1–$2");
        const f = factor(cpi, basis, base, dollarYearOf(r));
        value[i] = toU16(r.value == null ? null : r.value * f);
        moe[i] = toU16(r.moe == null ? null : r.moe * f);
        flags[i] = (r.value == null ? CubeFlag.noEstimate : 0) | (r.top ? CubeFlag.topCoded : 0) | (r.xw ? CubeFlag.crosswalked : 0);
      }
      return { year, value, moe, flags };
    }),
  );
  if (unmatched) log(`${name}: ${unmatched / BASES.length} values had no shape in the tile layer`);
  return { years, slices, series, periods };
}

export async function buildRent() {
  const store = openStore();
  await withDuck(async (d) => {
    const { base, cpi } = await loadCpi(d);
    const root = (await readPubJson<{ datasets: Record<string, { manifest: string }> }>(store, "manifest.json"))!;
    const geo = (await readPubJson<{ ids: Record<string, string>; files: { places: string } }>(store, root.datasets.geo!.manifest))!;
    const ids = async (k: string): Promise<string[]> => (await readPubJson<string[]>(store, geo.ids[k]!))!;

    const cubes: Record<string, CubeEntry> = {};
    const years: Record<string, number[]> = {};
    const breaks: Record<string, Record<string, Record<string, number[]>>> = {};

    const tIds = await ids("tract-2020");
    const tRows = await tractRows(d);
    const t = await writeCubes(store, "acs5.tract.2020", tIds, tRows, cpi, base, (r) => r.year);
    cubes["acs5.tract.2020"] = {
      source: "acs5", level: "tract", vintage: 2020, ids: geo.ids["tract-2020"]!, tiles: "tract-2020",
      measure: "median_gross_rent", unit: "usd_month", slices: t.slices, series: t.series, periods: t.periods,
      crosswalked_years: t.years.filter((y) => y < 2020),
    };
    years.tract = t.years;

    const real = (r: Row, basis: Basis) => (r.value ?? 0) * factor(cpi, basis, base, r.year);
    breaks.tract = { amount: Object.fromEntries(BASES.map((b) => [b, niceBreaks(tRows.filter((r) => r.value != null && r.year >= 2010).map((r) => real(r, b)), 50)])), change: {} };
    const baseline = 2010;
    const latest = Math.max(...t.years);
    const at = (y: number) => new Map(tRows.filter((r) => r.year === y && r.value != null).map((r) => [r.geo_id, r]));
    const b0 = at(baseline);
    const chg: { id: string; c: number; m: number; clear: boolean; y: number; sure: boolean }[] = [];
    for (const y of t.years.filter((y) => y > baseline)) {
      for (const [id, r1] of at(y)) {
        const r0 = b0.get(id);
        if (!r0 || r0.top || r1.top) continue;
        const v0 = real(r0, "real-all"), v1 = real(r1, "real-all");
        const m0 = (r0.moe ?? 0) * factor(cpi, "real-all", base, r0.year), m1 = (r1.moe ?? 0) * factor(cpi, "real-all", base, r1.year);
        const c = (v1 / v0 - 1) * 100;
        const m = (Math.sqrt(m0 * m0 + m1 * m1) / v0) * 100;
        const sure = (m0 === 0 || m0 / 1.645 / v0 <= 0.3) && (m1 === 0 || m1 / 1.645 / v1 <= 0.3) && (c === 0 || m / 1.645 / Math.abs(c) <= 0.3);
        chg.push({ id, c, m, clear: Math.abs(c) > m, y, sure });
      }
    }
    const absC = chg.filter((x) => x.clear).map((x) => Math.abs(x.c)).sort((a, b) => a - b);
    const inner = 2, mid = Math.max(inner + 2, Math.round(quantile(absC, 0.4))), outer = Math.max(mid + 4, Math.round(quantile(absC, 0.8)));
    breaks.tract.change!.pct = [-outer, -mid, -inner, inner, mid, outer];

    const nRows = await d.all<Row>(`SELECT geo_id, year::INT AS year, value, moe, list_contains(flags,'top_coded') top, false xw, period FROM read_parquet(${obs("acs5_nta")}) WHERE geo_vintage = 2020 ORDER BY year, geo_id`);
    const n = await writeCubes(store, "acs5_nta.nta.2020", await ids("nta-2020"), nRows, cpi, base, (r) => r.year);
    cubes["acs5_nta.nta.2020"] = { source: "acs5_nta", level: "nta", vintage: 2020, ids: geo.ids["nta-2020"]!, tiles: "nta-2020", measure: "median_gross_rent", unit: "usd_month", slices: n.slices, series: n.series, periods: n.periods };
    years.nta = n.years;
    breaks.nta = { amount: { "real-all": niceBreaks(nRows.filter((r) => r.value != null).map((r) => real(r, "real-all")), 50) } };

    const zRows = await d.all<Row>(`SELECT geo_id, year::INT AS year, value, moe, list_contains(flags,'top_coded') top, false xw, period FROM read_parquet(${obs("acs5_zcta")}) ORDER BY year, geo_id`);
    const z = await writeCubes(store, "acs5.zip.2020", await ids("zip-2020"), zRows, cpi, base, (r) => r.year);
    cubes["acs5.zip.2020"] = { source: "acs5", level: "zip", vintage: 2020, ids: geo.ids["zip-2020"]!, tiles: "zip-2020", measure: "median_gross_rent", unit: "usd_month", slices: z.slices, series: z.series, periods: z.periods };
    years.zip = z.years;
    breaks.zip = { amount: { "real-all": niceBreaks(zRows.filter((r) => r.value != null).map((r) => real(r, "real-all")), 50) } };

    const cb = await d.all<{ geo_type: string; geo_id: string; year: number; value: number; moe: number }>(`SELECT geo_type, geo_id, year::INT AS year, value, moe FROM read_parquet(${obs("acs1")}) WHERE geo_type IN ('city','borough') AND value IS NOT NULL ORDER BY year`);
    const lane = (geoType: string, id?: string) => {
      const rs = cb.filter((r) => r.geo_type === geoType && (id === undefined || r.geo_id === id));
      return {
        years: rs.map((r) => r.year),
        ...Object.fromEntries(BASES.map((b) => [b, rs.map((r) => Math.round(r.value * factor(cpi, b, base, r.year)))])),
        moe: Object.fromEntries(BASES.map((b) => [b, rs.map((r) => Math.round(r.moe * factor(cpi, b, base, r.year)))])),
      };
    };
    const boroughIds = [...new Set(cb.filter((r) => r.geo_type === "borough").map((r) => r.geo_id))];

    const latestChg = chg.filter((x) => x.y === latest);
    const sortedC = latestChg.map((x) => x.c).sort((a, b) => a - b);
    const places = (await readPubJson<{ tract: Record<string, [string, string, string, number, number]>; nta: Record<string, [string, string, number, number]> }>(store, geo.files.places))!;
    const seen = new Set<string>();
    const rises = latestChg.filter((x) => x.clear && x.sure).sort((a, b) => b.c - a.c).filter((x) => {
      const nta = places.tract[x.id]?.[1] ?? x.id;
      if (seen.has(nta)) return false;
      seen.add(nta);
      return true;
    }).slice(0, 5).map((x) => ({ id: x.id, c: Math.round(x.c * 10) / 10, m: Math.round(x.m * 10) / 10 }));
    const tractsLatest = at(latest);
    const amounts = [...tractsLatest.values()].map((r) => real(r, "real-all")).sort((a, b) => a - b);
    const headline = {
      baseline, latest, baselineSpan: span(baseline), latestSpan: span(latest),
      tracts: tIds.length, tractsWithChange: latestChg.length,
      medianChange: Math.round(quantile(sortedC, 0.5) * 10) / 10,
      iqrChange: [Math.round(quantile(sortedC, 0.25) * 10) / 10, Math.round(quantile(sortedC, 0.75) * 10) / 10],
      clearRise15: latestChg.filter((x) => x.clear && x.c >= 15).length,
      clearFall: latestChg.filter((x) => x.clear && x.c < 0).length,
      withinMargin: latestChg.filter((x) => !x.clear).length,
      medianAmount: Math.round(quantile(amounts, 0.5)),
      rises, city: lane("city"), boroughs: Object.fromEntries(boroughIds.map((id) => [id, lane("borough", id)])),
      cpi: { base, note: "CPI-U, New York-Newark-Jersey City; 2025 has 11 of 12 months (BLS published no October 2025 index)." },
    };

    const version = `v-${new Date().toISOString().slice(0, 10)}-${Date.now().toString(36)}`;
    const profDir = `profiles/rent/${version}`;
    const byTract = new Map<string, Row[]>();
    for (const r of tRows) (byTract.get(r.geo_id) ?? byTract.set(r.geo_id, []).get(r.geo_id)!).push(r);
    for (const id of tIds) {
      const rs = (byTract.get(id) ?? []).sort((a, b) => a.year - b.year);
      const p = {
        id, years: rs.map((r) => r.year), periods: rs.map((r) => r.period.replace(/^(\d{4})-\d{2}(\d{2})$/, "$1–$2")),
        value: Object.fromEntries(BASES.map((b) => [b, rs.map((r) => (r.value == null ? null : Math.round(r.value * factor(cpi, b, base, r.year))))])),
        moe: Object.fromEntries(BASES.map((b) => [b, rs.map((r) => (r.moe == null ? null : Math.round(r.moe * factor(cpi, b, base, r.year))))])),
        top: rs.map((r) => (r.top ? 1 : 0)), xw: rs.map((r) => (r.xw ? 1 : 0)),
      };
      await store.put(`${PUB}${profDir}/tract/${id}.json`, JSON.stringify(p), "application/json");
    }

    const prev = root.datasets.rent ? await readPubJson<{ years: { tract?: number[] } }>(store, root.datasets.rent.manifest) : undefined;
    const added = prev ? t.years.filter((y) => !prev.years.tract?.includes(y)) : t.years;
    const published = await publishSet(store, {
      dataset: "rent",
      source_updated_at: { acs5: "2025-12-11", acs1: "2026-09-17", cpi: "2026-11-13" },
      inputs: { warehouse: "warehouse/obs/dataset=rent", cpi: "warehouse/ref/cpi.parquet" },
      base_year: base, years, breaks, cubes, profiles: profDir + "/", headline,
      quality: {
        version: QUALITY_VERSION, checked_at: new Date().toISOString(),
        measures: {
          median_gross_rent: {
            topcoded: {
              at: 3501,
              share: tractsLatest.size ? Math.round(([...tractsLatest.values()].filter((r) => r.top).length / tractsLatest.size) * 1000) / 1000 : 0,
              years: [...new Set(tRows.filter((r) => r.top).map((r) => r.year))].sort((a, b) => a - b),
              uncapped: "pumsrent",
            },
          },
        },
        issues: [],
      },
      changes: {
        kind: "publish",
        summary: prev ? (added.length ? `ACS ${added.map((y) => span(y)).join(", ")} added` : "Rebuilt with no new years") : `Rent history from ${t.years[0]} to ${span(latest)} published`,
        years_added: added,
        rows: { added: tRows.length + nRows.length + zRows.length, changed: 0, deleted: 0 },
      },
    });
    log(`rent: tract years ${t.years.join(",")}; change breaks ${breaks.tract.change!.pct.join(",")}; median change ${headline.medianChange}% ; published ${published}`);
  });
}
