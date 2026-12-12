// Every restaurant's latest inspection, from DOHMH's inspection results (43nn-pn8j), plus open
// restaurants by cuisine per ZIP, NTA, and borough (cuisines.json).
import { RESTAURANT_FAIL, RESTAURANT_FAIL_SCORE, RESTAURANT_FIELDS, type RestaurantsIndex } from "@bludhaven/schema";
import { paths } from "../config";
import { loadPlacePolys, q, withSpatial } from "../duck";
import { pullSocrataFile } from "../io/fetch";
import { NTA_COUNTY, round, text } from "../io/fields";
import { log } from "../log";
import { hash8, openStore, PUB, publishSet, readPubJson } from "../publish/publish";

export const INSPECTIONS_ID = "43nn-pn8j";
export { RESTAURANT_FIELDS };
export const FAIL_SCORE = RESTAURANT_FAIL_SCORE;
export const FAIL = RESTAURANT_FAIL;
export const CLOSURE_MONTHS = 12;
export const OPEN_MONTHS = 18;
const NOT_A_CUISINE = /^(not listed|n\/a|other)/i;

export interface Latest { score: number | null; grade: string | null; closed: boolean }
export interface CuisineRow { cuisine: unknown; zip: unknown; nta: unknown; inspected: string }
export interface CuisinesFile {
  v: 1; as_of: string; since: string; cuisines: string[]; city: number[];
  borough: Record<string, number[]>; nta: Record<string, number[]>; zip: Record<string, number[]>;
  zip_boro: Record<string, string>; zip_nta: Record<string, string>;
}

/** The ways a restaurant's latest inspection fails, as FAIL bits (0 = passing). */
export function failFlags(r: Latest) {
  return (r.closed ? FAIL.closed : 0) | (r.grade === "C" ? FAIL.grade_c : 0) | (r.score !== null && r.score >= FAIL_SCORE ? FAIL.score : 0);
}

/** Worst first: closed before open, then failing before passing, then by score, then most recent. */
export function worstFirst<T extends { failed: number; score: number | null; inspected: string }>(a: T, b: T) {
  return (b.failed & FAIL.closed) - (a.failed & FAIL.closed) || Number(b.failed > 0) - Number(a.failed > 0)
    || (b.score ?? -1) - (a.score ?? -1) || b.inspected.localeCompare(a.inspected);
}

/** The date `months` before `asOf` (YYYY-MM-DD). */
export function openSince(asOf: string, months = OPEN_MONTHS): string {
  const d = new Date(`${asOf}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - months);
  return d.toISOString().slice(0, 10);
}

/** Restaurants whose latest closure falls within `months` of `asOf` (YYYY-MM-DD), most recent first. */
export function recentClosures<T extends { last_closed: unknown }>(rows: readonly T[], asOf: string, months = CLOSURE_MONTHS): T[] {
  const from = openSince(asOf, months);
  return rows.filter((r) => typeof r.last_closed === "string" && r.last_closed >= from)
    .sort((a, b) => String(b.last_closed).localeCompare(String(a.last_closed)));
}

/** Open restaurants by cuisine per ZIP, NTA, and borough. */
export function cuisineCounts(rows: readonly CuisineRow[], asOf: string): CuisinesFile {
  const since = openSince(asOf);
  const open = rows.filter((r) => r.inspected >= since && text(r.cuisine) !== null && !NOT_A_CUISINE.test(String(r.cuisine)));
  const total = new Map<string, number>();
  for (const r of open) { const c = String(r.cuisine).trim(); total.set(c, (total.get(c) ?? 0) + 1); }
  const cuisines = [...total].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c]) => c);
  const at = new Map(cuisines.map((c, i) => [c, i]));
  const tally = (m: Record<string, number[]>, k: string | null, i: number) => {
    if (!k) return;
    const a = (m[k] ??= []);
    while (a.length <= i) a.push(0);
    a[i] = (a[i] ?? 0) + 1;
  };
  const bump = (m: Map<string, Map<string, number>>, k: string, v: string) => {
    const c = m.get(k) ?? m.set(k, new Map()).get(k)!;
    c.set(v, (c.get(v) ?? 0) + 1);
  };
  const most = (c: Map<string, number>) => [...c].sort((x, y) => y[1] - x[1])[0]?.[0] ?? "";
  const out: CuisinesFile = { v: 1, as_of: asOf, since, cuisines, city: cuisines.map((c) => total.get(c) ?? 0), borough: {}, nta: {}, zip: {}, zip_boro: {}, zip_nta: {} };
  const zipBoros = new Map<string, Map<string, number>>(), zipNtas = new Map<string, Map<string, number>>();
  for (const r of open) {
    const i = at.get(String(r.cuisine).trim()) ?? 0;
    const nta = text(r.nta), zip = text(r.zip);
    const boro = nta ? (NTA_COUNTY[nta.slice(0, 2)] ?? null) : null;
    tally(out.nta, nta, i); tally(out.zip, zip, i); tally(out.borough, boro, i);
    if (zip && boro && nta) { bump(zipBoros, zip, boro); bump(zipNtas, zip, nta); }
  }
  for (const [zip, b] of zipBoros) out.zip_boro[zip] = most(b);
  for (const [zip, n] of zipNtas) out.zip_nta[zip] = most(n);
  return out;
}

type Row = Record<(typeof RESTAURANT_FIELDS)[number], unknown> & { failed: number; score: number | null; inspected: string };

export async function buildRestaurants() {
  const src = await pullSocrataFile(
    INSPECTIONS_ID,
    "csv",
    {
      $select: "camis, dba, boro, building, street, zipcode, cuisine_description, inspection_date, inspection_type, action, violation_code, violation_description, critical_flag, score, grade, grade_date, latitude, longitude",
      $where: "inspection_date > '1901-01-01'",
      $order: ":id",
      $limit: "2000000",
    },
    { dir: paths.raw("socrata", `${INSPECTIONS_ID}-restaurants`), timeoutMs: 900_000 },
  );
  const store = openStore();
  const { at, raw, violations } = await withSpatial(async (d) => {
    await d.run(`CREATE TEMP TABLE r AS SELECT * FROM read_csv(${q(src.file)}, header = true, all_varchar = true)`);
    await d.run(`CREATE TEMP TABLE insp AS SELECT camis, TRY_CAST(inspection_date AS TIMESTAMP)::DATE d, inspection_type t,
        max(action) action, max(TRY_CAST(score AS INT)) score, max(grade) FILTER (WHERE grade IN ('A', 'B', 'C')) grade,
        count(*) FILTER (WHERE critical_flag = 'Critical')::INT crit,
        list(DISTINCT violation_code ORDER BY violation_code) FILTER (WHERE critical_flag = 'Critical' AND violation_code IS NOT NULL) codes
      FROM r GROUP BY ALL`);
    await d.run(`CREATE TEMP TABLE rest AS
      WITH info AS (SELECT camis, arg_max(trim(dba), inspection_date) name,
          arg_max(trim(concat_ws(' ', nullif(trim(building), ''), nullif(trim(street), ''))), inspection_date) address,
          arg_max(substr(trim(zipcode), 1, 5), inspection_date) zip0, arg_max(cuisine_description, inspection_date) cuisine,
          arg_max(TRY_CAST(latitude AS DOUBLE), inspection_date) FILTER (WHERE TRY_CAST(latitude AS DOUBLE) BETWEEN 40.4 AND 41.0) lat,
          arg_max(TRY_CAST(longitude AS DOUBLE), inspection_date) FILTER (WHERE TRY_CAST(longitude AS DOUBLE) BETWEEN -74.3 AND -73.6) lon
        FROM r GROUP BY camis),
      scored AS (SELECT camis, arg_max(struct_pack(d, score, action, crit, codes), strftime(d, '%Y%m%d') || lpad(score::VARCHAR, 4, '0')) s FROM insp WHERE score IS NOT NULL GROUP BY camis),
      graded AS (SELECT camis, arg_max(struct_pack(d, grade), d) g FROM insp WHERE grade IS NOT NULL GROUP BY camis),
      closed AS (SELECT camis, max(d) last_closed FROM insp WHERE action ILIKE '%closed%' GROUP BY camis)
      SELECT i.*, s.s.d inspected, s.s.score score, coalesce(s.s.action ILIKE '%closed%', false) closed, s.s.crit critical, s.s.codes codes,
        g.g.grade grade, g.g.d graded, c.last_closed
      FROM info i JOIN scored s USING (camis) LEFT JOIN graded g USING (camis) LEFT JOIN closed c USING (camis)`);
    await loadPlacePolys(d, ["tract", "nta", "zip"]);
    const placed = await d.all<{ camis: string; tract: string | null; nta: string | null; zip: string | null }>(`
      WITH p AS (SELECT camis, ST_Point(lon, lat) g FROM rest WHERE lat IS NOT NULL AND lon IS NOT NULL)
      SELECT p.camis, (SELECT any_value(geo_id) FROM poly_tract t WHERE ST_Contains(t.geom, p.g)) tract,
        (SELECT any_value(geo_id) FROM poly_nta t WHERE ST_Contains(t.geom, p.g)) nta,
        (SELECT any_value(geo_id) FROM poly_zip t WHERE ST_Contains(t.geom, p.g)) zip FROM p`);
    const raw = await d.all<Record<string, unknown>>(`SELECT camis, name, address, zip0, cuisine, lon, lat, inspected::VARCHAR inspected, score, grade, graded::VARCHAR graded, last_closed::VARCHAR last_closed, closed, critical, codes FROM rest`);
    const violations = Object.fromEntries((await d.all<{ c: string; t: string }>(`SELECT violation_code c, arg_max(violation_description, TRY_CAST(inspection_date AS TIMESTAMP)) t FROM r WHERE violation_code IS NOT NULL AND critical_flag = 'Critical' GROUP BY 1 ORDER BY 1`)).map((v) => [v.c, v.t]));
    return { at: new Map(placed.map((p) => [p.camis, p])), raw, violations };
  });

  const rows: Row[] = raw.map((x) => {
    const p = at.get(String(x.camis));
    const score = x.score == null ? null : Number(x.score);
    const grade = (x.grade as string | null) ?? null;
    return {
      camis: String(x.camis), name: x.name, address: x.address, zip: p?.zip ?? x.zip0 ?? null, cuisine: x.cuisine ?? null,
      lon: x.lon == null ? null : round(Number(x.lon)), lat: x.lat == null ? null : round(Number(x.lat)),
      tract: p?.tract ?? null, nta: p?.nta ?? null, inspected: String(x.inspected), score, grade,
      graded: x.graded ?? null, last_closed: x.last_closed ?? null, critical: Number(x.critical ?? 0),
      codes: (x.codes as string[] | null) ?? [], failed: failFlags({ score, grade, closed: Boolean(x.closed) }),
    };
  }).sort(worstFirst);
  const enc = (r: Row) => RESTAURANT_FIELDS.map((f) => r[f]);
  const counts = (key: "tract" | "nta" | "zip") => {
    const m: Record<string, [number, number, number]> = {};
    for (const r of rows) {
      const k = r[key] as string | null;
      if (!k) continue;
      const c = (m[k] ??= [0, 0, 0]);
      c[0]++; if (r.failed) c[1]++; if (r.failed & FAIL.closed) c[2]++;
    }
    return m;
  };
  const zipNtas: Record<string, string[]> = {};
  for (const r of rows) if (r.zip) zipNtas[r.zip as string] = [...new Set([...(zipNtas[r.zip as string] ?? []), (r.nta as string | null) ?? "_"])];
  const failing = rows.filter((r) => r.failed);
  const byNta = new Map<string, Row[]>();
  for (const r of rows) (byNta.get((r.nta as string | null) ?? "_") ?? byNta.set((r.nta as string | null) ?? "_", []).get((r.nta as string | null) ?? "_")!).push(r);

  const base = `restaurants/${hash8(await Bun.file(src.file).bytes())}/`;
  for (const [n, list] of byNta) await store.put(`${PUB}${base}nta/${n}.json`, JSON.stringify(list.map(enc)), "application/json");
  await store.put(`${PUB}${base}failed.json`, JSON.stringify(failing.map(enc)), "application/json");
  await store.put(`${PUB}${base}closures.json`, JSON.stringify(recentClosures(rows, src.stamp).map(enc)), "application/json");
  const totals = { restaurants: rows.length, failing: failing.length, closed: rows.filter((r) => r.failed & FAIL.closed).length, grade_c: rows.filter((r) => r.failed & FAIL.grade_c).length, score_28: rows.filter((r) => r.failed & FAIL.score).length, unplaced: byNta.get("_")?.length ?? 0 };
  const index: RestaurantsIndex = { v: 1, as_of: src.stamp, fields: RESTAURANT_FIELDS, fail: { ...FAIL, score_from: FAIL_SCORE }, violations, totals, tract: counts("tract"), nta: counts("nta"), zip: counts("zip"), zip_ntas: zipNtas };
  await store.put(`${PUB}${base}index.json`, JSON.stringify(index), "application/json");
  const cuisines = cuisineCounts(rows, src.stamp);
  const cuisinesBody = JSON.stringify(cuisines);
  const cuisinesPath = `${base}cuisines.${hash8(cuisinesBody)}.json`;
  await store.put(`${PUB}${cuisinesPath}`, cuisinesBody, "application/json");

  const root = await readPubJson<{ datasets: Record<string, unknown> }>(store, "manifest.json");
  const v = await publishSet(store, {
    dataset: "restaurantlists",
    source_updated_at: { [INSPECTIONS_ID]: src.stamp },
    inputs: { [INSPECTIONS_ID]: src.file.replace(paths.raw(), "raw") },
    files: { index: `${base}index.json`, failed: `${base}failed.json`, nta: `${base}nta/`, closures: `${base}closures.json`, cuisines: cuisinesPath },
    headline: totals,
    changes: { kind: "publish", summary: root?.datasets.restaurantlists ? `Restaurant inspections refreshed (${src.stamp})` : `${totals.restaurants.toLocaleString("en-US")} restaurants' latest inspections, ${totals.failing.toLocaleString("en-US")} failing` },
  });
  log(`restaurants: ${totals.restaurants} restaurants, ${totals.failing} failing (${totals.closed} closed, ${totals.grade_c} graded C, ${totals.score_28} scored 28+), ${totals.unplaced} unplaced, ${cuisines.cuisines.length} cuisines; ${v}`);
}
