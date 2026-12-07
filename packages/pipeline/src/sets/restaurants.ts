// Every restaurant's latest inspection, from DOHMH's inspection results (43nn-pn8j): one row per
// restaurant with its latest score, letter grade, critical violations and closures, placed in a
// tract, NTA and ZIP. Shipped as small files: an index with counts per place, one file per NTA
// (every restaurant there, worst first), the citywide list of restaurants that fail today, and every
// restaurant closed in the last year, open again or not (closures.json).
//
// "Fails" is defined from the city's own scale, on the restaurant's latest inspection:
//   closed  DOHMH closed it (the action says "closed" or "re-closed"); it stays so until a reopening
//           inspection, which is itself a later scored inspection.
//   grade_c its latest letter grade is C.
//   score   its latest score is 28 or more, the C range (14–27 is B, 0–13 is A). An initial
//           inspection scoring 28+ gets no grade until re-inspection, so this catches those too.
import { mkdir } from "node:fs/promises";
import { RESTAURANT_FAIL, RESTAURANT_FAIL_SCORE, RESTAURANT_FIELDS, type RestaurantsIndex } from "@bludhaven/schema";
import { createHash } from "node:crypto";
import { config, paths } from "../config";
import { Duck, q } from "../duck";
import { log } from "../log";
import { hash8, openStore, publishDataset, PUB } from "../publish/publish";
import { viewMeta } from "../sources/socrata/meta";
import { cuisineCounts } from "./cuisines";

export const INSPECTIONS_ID = "43nn-pn8j";
export { RESTAURANT_FIELDS };
/** Scores from this up are in the C range. */
export const FAIL_SCORE = RESTAURANT_FAIL_SCORE;
export const FAIL = RESTAURANT_FAIL;

export interface Latest {
  score: number | null;
  /** Latest letter grade (A, B, C) and its date. */
  grade: string | null;
  /** True when the latest scored inspection closed the restaurant. */
  closed: boolean;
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

/** How far back closures.json reaches. */
export const CLOSURE_MONTHS = 12;
/** Restaurants whose latest closure falls within `months` of `asOf` (YYYY-MM-DD), most recent first. */
export function recentClosures<T extends { last_closed: unknown }>(rows: readonly T[], asOf: string, months = CLOSURE_MONTHS): T[] {
  const d = new Date(`${asOf}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - months);
  const from = d.toISOString().slice(0, 10);
  return rows.filter((r) => typeof r.last_closed === "string" && r.last_closed >= from)
    .sort((a, b) => String(b.last_closed).localeCompare(String(a.last_closed)));
}

async function pull() {
  const headers: Record<string, string> = config.socrata.appToken ? { "X-App-Token": config.socrata.appToken } : {};
  const meta = await viewMeta(INSPECTIONS_ID);
  const stamp = new Date(meta.rowsUpdatedAt * 1000).toISOString().slice(0, 10);
  const dir = paths.raw("socrata", `${INSPECTIONS_ID}-restaurants`);
  await mkdir(dir, { recursive: true });
  const file = `${dir}/${stamp}.csv`;
  if (!(await Bun.file(file).exists())) {
    const u = new URL(`${config.socrata.domain}/resource/${INSPECTIONS_ID}.csv`);
    u.searchParams.set("$select", "camis, dba, boro, building, street, zipcode, cuisine_description, inspection_date, inspection_type, action, violation_code, violation_description, critical_flag, score, grade, grade_date, latitude, longitude");
    u.searchParams.set("$where", "inspection_date > '1901-01-01'");
    u.searchParams.set("$order", ":id");
    u.searchParams.set("$limit", "2000000");
    const res = await fetch(u, { headers, signal: AbortSignal.timeout(900_000) });
    if (!res.ok) throw new Error(`${INSPECTIONS_ID}: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
    const body = new Uint8Array(await res.arrayBuffer());
    await Bun.write(file, body);
    await Bun.write(`${file}.sha256`, createHash("sha256").update(body).digest("hex") + "\n");
  }
  return { file, stamp };
}

type Row = Record<(typeof RESTAURANT_FIELDS)[number], unknown> & { failed: number; score: number | null; inspected: string };

export async function buildRestaurants() {
  const src = await pull();
  const store = openStore();
  const d = await Duck.open();
  await d.spatial();
  await d.run(`CREATE TEMP TABLE r AS SELECT * FROM read_csv(${q(src.file)}, header = true, all_varchar = true)`);
  // One row per inspection (the source has one row per violation cited).
  await d.run(`CREATE TEMP TABLE insp AS SELECT camis, TRY_CAST(inspection_date AS TIMESTAMP)::DATE d, inspection_type t,
      max(action) action, max(TRY_CAST(score AS INT)) score,
      max(grade) FILTER (WHERE grade IN ('A', 'B', 'C')) grade,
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
  for (const [lvl, key] of [["tract", "tract-2020"], ["nta", "nta-2020"], ["zip", "zip-2020"]] as const)
    await d.run(`CREATE TEMP TABLE poly_${lvl} AS SELECT geo_id, geom FROM ST_Read(${q(paths.work("tiles", `${key}.geojsons`))})`);
  const placed = await d.all<{ camis: string; tract: string | null; nta: string | null; zip: string | null }>(`
    WITH p AS (SELECT camis, ST_Point(lon, lat) g FROM rest WHERE lat IS NOT NULL AND lon IS NOT NULL)
    SELECT p.camis, (SELECT any_value(geo_id) FROM poly_tract t WHERE ST_Contains(t.geom, p.g)) tract,
      (SELECT any_value(geo_id) FROM poly_nta t WHERE ST_Contains(t.geom, p.g)) nta,
      (SELECT any_value(geo_id) FROM poly_zip t WHERE ST_Contains(t.geom, p.g)) zip FROM p`);
  const at = new Map(placed.map((p) => [p.camis, p]));
  const raw = await d.all<Record<string, unknown>>(`SELECT camis, name, address, zip0, cuisine, lon, lat, inspected::VARCHAR inspected, score, grade, graded::VARCHAR graded,
    last_closed::VARCHAR last_closed, closed, critical, codes FROM rest`);
  const violations = Object.fromEntries((await d.all<{ c: string; t: string }>(`SELECT violation_code c, arg_max(violation_description, TRY_CAST(inspection_date AS TIMESTAMP)) t
    FROM r WHERE violation_code IS NOT NULL AND critical_flag = 'Critical' GROUP BY 1 ORDER BY 1`)).map((v) => [v.c, v.t]));
  d.close();

  const r5 = (v: unknown) => (v == null ? null : Math.round(Number(v) * 1e5) / 1e5);
  const rows: Row[] = raw.map((x) => {
    const p = at.get(String(x.camis));
    const score = x.score == null ? null : Number(x.score);
    const grade = (x.grade as string | null) ?? null;
    return {
      camis: String(x.camis), name: x.name, address: x.address, zip: p?.zip ?? x.zip0 ?? null, cuisine: x.cuisine ?? null,
      lon: r5(x.lon), lat: r5(x.lat), tract: p?.tract ?? null, nta: p?.nta ?? null,
      inspected: String(x.inspected), score, grade, graded: x.graded ?? null, last_closed: x.last_closed ?? null,
      critical: Number(x.critical ?? 0), codes: (x.codes as string[] | null) ?? [],
      failed: failFlags({ score, grade, closed: Boolean(x.closed) }),
    };
  }).sort(worstFirst);
  const enc = (r: Row) => RESTAURANT_FIELDS.map((f) => r[f]);

  // Counts per place: [restaurants, failing, closed].
  const counts = (key: "tract" | "nta" | "zip") => {
    const m: Record<string, [number, number, number]> = {};
    for (const r of rows) {
      const k = r[key] as string | null;
      if (!k) continue;
      const c = (m[k] ??= [0, 0, 0]);
      c[0]++;
      if (r.failed) c[1]++;
      if (r.failed & FAIL.closed) c[2]++;
    }
    return m;
  };
  // Which NTA files hold each ZIP's restaurants.
  const zipNtas: Record<string, string[]> = {};
  for (const r of rows) if (r.zip) zipNtas[r.zip as string] = [...new Set([...(zipNtas[r.zip as string] ?? []), (r.nta as string | null) ?? "_"])];

  const failing = rows.filter((r) => r.failed);
  const byNta = new Map<string, Row[]>();
  for (const r of rows) byNta.set((r.nta as string | null) ?? "_", [...(byNta.get((r.nta as string | null) ?? "_") ?? []), r]);
  const base = `restaurants/${hash8(await Bun.file(src.file).bytes())}/`;
  for (const [n, list] of byNta) await store.put(`${PUB}${base}nta/${n}.json`, JSON.stringify(list.map(enc)), "application/json");
  await store.put(`${PUB}${base}failed.json`, JSON.stringify(failing.map(enc)), "application/json");
  const closures = recentClosures(rows, src.stamp);
  await store.put(`${PUB}${base}closures.json`, JSON.stringify(closures.map(enc)), "application/json");
  const totals = { restaurants: rows.length, failing: failing.length, closed: rows.filter((r) => r.failed & FAIL.closed).length, grade_c: rows.filter((r) => r.failed & FAIL.grade_c).length, score_28: rows.filter((r) => r.failed & FAIL.score).length, unplaced: byNta.get("_")?.length ?? 0 };
  const index: RestaurantsIndex = {
    v: 1, as_of: src.stamp, fields: RESTAURANT_FIELDS, fail: { ...FAIL, score_from: FAIL_SCORE }, violations, totals,
    /** place id -> [restaurants, failing, closed] */
    tract: counts("tract"), nta: counts("nta"), zip: counts("zip"),
    /** ZIP -> the NTA files ("nta/<id>.json", "_" for unplaced) that hold its restaurants. */
    zip_ntas: zipNtas,
  };
  await store.put(`${PUB}${base}index.json`, JSON.stringify(index), "application/json");
  const cuisines = cuisineCounts(rows, src.stamp);
  // Named by its own content: its code changes more often than the source, and a published key is never rewritten.
  const cuisinesBody = JSON.stringify(cuisines);
  const cuisinesPath = `${base}cuisines.${hash8(cuisinesBody)}.json`;
  await store.put(`${PUB}${cuisinesPath}`, cuisinesBody, "application/json");

  const root = JSON.parse(new TextDecoder().decode((await store.get(PUB + "manifest.json")))) as { datasets: Record<string, unknown> };
  const v = await publishDataset(store, {
    // Its own id: the points pipeline publishes "restaurants" (the inspection counts), and two
    // producers of one id overwrite each other's manifest (QA-192, as subwayfacts did in #322).
    dataset: "restaurantlists",
    refreshed_at: new Date().toISOString(),
    source_updated_at: { [INSPECTIONS_ID]: src.stamp },
    watermark: null,
    inputs: { [INSPECTIONS_ID]: src.file.replace(paths.raw(), "raw") },
    years: {},
    breaks: {},
    cubes: {},
    files: { index: `${base}index.json`, failed: `${base}failed.json`, nta: `${base}nta/`, closures: `${base}closures.json`, cuisines: cuisinesPath },
    headline: totals,
    changes: { kind: "publish", summary: root.datasets.restaurantlists ? `Restaurant inspections refreshed (${src.stamp})` : `${totals.restaurants.toLocaleString("en-US")} restaurants' latest inspections, ${totals.failing.toLocaleString("en-US")} failing` },
  });
  log(`restaurants: ${totals.restaurants} restaurants, ${totals.failing} failing (${totals.closed} closed, ${totals.grade_c} graded C, ${totals.score_28} scored 28+), ${totals.unplaced} unplaced, ${cuisines.cuisines.length} cuisines; ${v}`);
}
