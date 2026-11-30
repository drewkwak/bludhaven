// Motor vehicle collisions by intersection, from NYPD's crash reports (h9gi-nx95): crashes, people
// injured and killed, pedestrians and cyclists injured, by year, for every on-street and cross-street
// pair NYPD recorded. Street names are normalized and each pair is ordered, so "1 AVENUE & E 14 STREET"
// and "EAST 14TH ST & FIRST AVE" meet. An intersection's place is the mean of its geocoded crashes.
// Shipped as one file per NTA plus an index with the citywide worst intersections.
import { mkdir, readdir } from "node:fs/promises";
import { config, paths } from "../config";
import { Duck, q } from "../duck";
import { log } from "../log";
import { hash8, openStore, publishDataset, PUB } from "../publish/publish";
import { BIKE_CLASSES, BIKE_ID, pullBikeRoutes } from "./bikelanes";
import { ASP_CORNER_SHARDS, cornerKey, cornerShard, type AspCorners } from "@bludhaven/schema/asp";

export const COLLISIONS_ID = "h9gi-nx95";
/** A bike route this close to an intersection's point counts as at the intersection. */
export const BIKE_NEAR_M = 25;
/** Best facility first: protected, painted, shared, link. */
const BIKE_RANK_SQL = "CASE s.c WHEN 'I' THEN 1 WHEN 'II' THEN 2 WHEN 'III' THEN 3 ELSE 4 END";
/** Measures in the order of each year's values. */
export const CRASH_MEASURES = ["crashes", "injured", "killed", "ped_injured", "cyc_injured"] as const;
const FIRST_YEAR = 2013; // first full year of the dataset
const TOP = 500;
/** Years summed for ranking: the last five full years. */
const RECENT = 5;

const WORDS: Record<string, string> = {
  STREET: "ST", STR: "ST", AVENUE: "AVE", AV: "AVE", AVNUE: "AVE", BOULEVARD: "BLVD", BLVD: "BLVD", ROAD: "RD", PLACE: "PL",
  PARKWAY: "PKWY", PKY: "PKWY", EXPRESSWAY: "EXPY", EXPWY: "EXPY", EXWY: "EXPY", DRIVE: "DR", LANE: "LN", COURT: "CT",
  TERRACE: "TER", HIGHWAY: "HWY", BRIDGE: "BR", SQUARE: "SQ", TURNPIKE: "TPKE", EAST: "E", WEST: "W", NORTH: "N", SOUTH: "S",
  SAINT: "ST", FIRST: "1", SECOND: "2", THIRD: "3", FOURTH: "4", FIFTH: "5", SIXTH: "6", SEVENTH: "7", EIGHTH: "8", NINTH: "9", TENTH: "10", ELEVENTH: "11", TWELFTH: "12",
};

/** One spelling for a street name: upper case, single spaces, short suffixes and directions, no ordinal suffixes. */
export function normStreet(s: string | null | undefined) {
  const words = (s ?? "").toUpperCase().replace(/[.,']/g, "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  return words.map((w) => WORDS[w] ?? w.replace(/^(\d+)(ST|ND|RD|TH)$/, "$1")).join(" ");
}

/** The key of a street pair in a borough, in alphabetical order; null when either is missing or both are the same street. */
export function pairKey(boro: string | null | undefined, a: string | null | undefined, b: string | null | undefined) {
  const x = normStreet(a);
  const y = normStreet(b);
  if (!x || !y || x === y) return null;
  return [(boro ?? "").toUpperCase().trim() || "?", ...[x, y].sort()].join("|");
}

/** The SoQL for one year's counts by borough and street pair. */
export const collisionQuery = (year: number, offset: number) => ({
  $select: [
    "borough AS b", "on_street_name AS s1", "cross_street_name AS s2", "count(*) AS n",
    "sum(number_of_persons_injured) AS inj", "sum(number_of_persons_killed) AS k",
    "sum(number_of_pedestrians_injured) AS ped", "sum(number_of_cyclist_injured) AS cyc",
    "sum(case(latitude > 40 and longitude < -73, latitude, true, 0)) AS slat",
    "sum(case(latitude > 40 and longitude < -73, longitude, true, 0)) AS slon",
    "sum(case(latitude > 40 and longitude < -73, 1, true, 0)) AS ngeo",
  ].join(", "),
  $where: `crash_date >= '${year}-01-01T00:00:00' and crash_date < '${year + 1}-01-01T00:00:00' and on_street_name IS NOT NULL and cross_street_name IS NOT NULL`,
  $group: "borough, on_street_name, cross_street_name",
  $order: "borough, on_street_name, cross_street_name",
  $limit: "50000",
  $offset: String(offset),
});

type Raw = { b?: string; s1?: string; s2?: string; n: string; inj?: string; k?: string; ped?: string; cyc?: string; slat?: string; slon?: string; ngeo?: string };
const BORO_DIGIT: Record<string, number> = { MANHATTAN: 1, BRONX: 2, BROOKLYN: 3, QUEENS: 4, "STATEN ISLAND": 5 };
/**
 * Every geocoded street pair as a corner the search box can find ("34th and 5th", "Atlantic and
 * Flatbush"), keyed and sharded like the street-cleaning set's corners (schema/asp): those cover only
 * streets with cleaning signs, so Midtown's corners were missing (messy round 2, Nov 30).
 */
export function cornersOfPairs(list: readonly Intersection[]): AspCorners[] {
  const shards: AspCorners[] = Array.from({ length: ASP_CORNER_SHARDS }, () => ({}));
  const r5 = (v: number) => Math.round(v * 1e5) / 1e5;
  for (const x of list) {
    const b = BORO_DIGIT[x.boro];
    if (!b || !x.ngeo || !x.a || !x.b) continue;
    const k = cornerKey(x.a, x.b);
    const shard = shards[cornerShard(k)]!;
    const at = shard[k] ?? (shard[k] = []);
    if (!at.some((h) => h[0] === b)) at.push([b, r5(x.slon / x.ngeo), r5(x.slat / x.ngeo)]);
  }
  return shards;
}

export interface Intersection { boro: string; a: string; b: string; years: Map<number, number[]>; slat: number; slon: number; ngeo: number }

/** Merges raw grouped rows for one year into intersections keyed by pairKey. */
export function addYear(into: Map<string, Intersection>, year: number, rows: Raw[]) {
  for (const r of rows) {
    const key = pairKey(r.b, r.s1, r.s2);
    if (!key) continue;
    const [boro, a, b] = key.split("|") as [string, string, string];
    const x = into.get(key) ?? { boro, a, b, years: new Map(), slat: 0, slon: 0, ngeo: 0 };
    const v = x.years.get(year) ?? CRASH_MEASURES.map(() => 0);
    [r.n, r.inj, r.k, r.ped, r.cyc].forEach((s, i) => (v[i]! += Number(s ?? 0) || 0));
    x.years.set(year, v);
    x.slat += Number(r.slat ?? 0) || 0;
    x.slon += Number(r.slon ?? 0) || 0;
    x.ngeo += Number(r.ngeo ?? 0) || 0;
    into.set(key, x);
  }
  return into;
}

/** Borough names as the crash file spells them, by the NTA code's prefix. */
export const NTA_BORO: Record<string, string> = { MN: "MANHATTAN", BX: "BRONX", BK: "BROOKLYN", QN: "QUEENS", SI: "STATEN ISLAND" };

/**
 * Folds crashes that left the borough blank into the same street pair in a named borough. NYPD
 * fills the borough in far more often from 2025 (19,600 blank in 2024, 6,800 in 2025), so keyed by
 * that field an intersection's earlier crashes sat under "?" and its count looked like a jump.
 * A blank pair joins the only borough with that pair, or, when several have it, the one whose
 * crashes are nearest its own. Pairs with no named twin keep "?" until their point places them.
 */
export function foldBlankBoroughs(all: Map<string, Intersection>) {
  const named = new Map<string, Intersection[]>();
  for (const x of all.values()) if (x.boro !== "?") named.set(`${x.a}|${x.b}`, [...(named.get(`${x.a}|${x.b}`) ?? []), x]);
  let folded = 0;
  for (const [key, x] of all) {
    if (x.boro !== "?") continue;
    const twins = named.get(`${x.a}|${x.b}`) ?? [];
    const near = (t: Intersection) =>
      x.ngeo && t.ngeo ? Math.hypot(t.slat / t.ngeo - x.slat / x.ngeo, t.slon / t.ngeo - x.slon / x.ngeo) : Infinity;
    const into = twins.length === 1 ? twins[0] : twins.filter((t) => near(t) < 0.01).sort((a, b) => near(a) - near(b))[0];
    if (!into) continue;
    for (const [y, v] of x.years) {
      const w = into.years.get(y) ?? CRASH_MEASURES.map(() => 0);
      into.years.set(y, w.map((n, i) => n + v[i]!));
    }
    into.slat += x.slat;
    into.slon += x.slon;
    into.ngeo += x.ngeo;
    all.delete(key);
    folded++;
  }
  return folded;
}

/** Sum of the measures over the given years. */
export const total = (x: Intersection, from = 0) => {
  const t = CRASH_MEASURES.map(() => 0);
  for (const [y, v] of x.years) if (y >= from) v.forEach((n, i) => (t[i]! += n));
  return t;
};

/** Ranks by people killed, then injured, then crashes (worst first). */
export const worstFirst = (a: number[], b: number[]) => b[2]! - a[2]! || b[1]! - a[1]! || b[0]! - a[0]!;

const headers = (): Record<string, string> => (config.socrata.appToken ? { "X-App-Token": config.socrata.appToken } : {});

async function getJson<T>(u: URL): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(u, { headers: headers(), signal: AbortSignal.timeout(600_000) }).catch((e) => e as Error);
    if (!(res instanceof Error) && res.ok) return (await res.json()) as T;
    if (attempt >= 4) throw new Error(`${u.pathname}: ${res instanceof Error ? res.message : res.status}`);
    await Bun.sleep(3000 * 2 ** attempt);
  }
}

/** A year's grouped rows, cached; years before last year are pulled once. */
async function pullYear(year: number): Promise<Raw[]> {
  const dir = paths.raw("intersections", COLLISIONS_ID);
  await mkdir(dir, { recursive: true });
  const file = `${dir}/${year}.json`;
  if (year < new Date().getFullYear() - 1 && (await Bun.file(file).exists())) return Bun.file(file).json();
  const rows: Raw[] = [];
  for (let offset = 0; ; offset += 50000) {
    const u = new URL(`${config.socrata.domain}/resource/${COLLISIONS_ID}.json`);
    for (const [k, v] of Object.entries(collisionQuery(year, offset))) u.searchParams.set(k, v);
    const page = await getJson<Raw[]>(u);
    rows.push(...page);
    if (page.length < 50000) break;
  }
  await Bun.write(file, JSON.stringify(rows));
  return rows;
}

export async function buildIntersections() {
  const meta = await getJson<{ rowsUpdatedAt: number }>(new URL(`${config.socrata.domain}/api/views/${COLLISIONS_ID}.json`));
  const stamp = new Date(meta.rowsUpdatedAt * 1000).toISOString().slice(0, 10);
  const thisYear = new Date().getFullYear();
  const all = new Map<string, Intersection>();
  for (let y = FIRST_YEAR; y <= thisYear; y++) addYear(all, y, await pullYear(y));
  log(`intersections: ${foldBlankBoroughs(all).toLocaleString("en-US")} blank-borough street pairs folded into their borough`);

  // Place each geocoded intersection in an NTA.
  const list = [...all.values()];
  const work = paths.work("intersections");
  await mkdir(work, { recursive: true });
  const pts = `${work}/points.csv`;
  await Bun.write(pts, "i,lon,lat\n" + list.map((x, i) => (x.ngeo ? `${i},${x.slon / x.ngeo},${x.slat / x.ngeo}` : "")).filter(Boolean).join("\n"));
  const d = await Duck.open();
  await d.spatial();
  await d.run(`CREATE TEMP TABLE poly AS SELECT geo_id, geom FROM ST_Read(${q(paths.work("tiles", "nta-2020.geojsons"))})`);
  const placed = await d.all<{ i: number; nta: string }>(`
    SELECT p.i, any_value(n.geo_id) nta FROM read_csv(${q(pts)}, header = true) p JOIN poly n ON ST_Contains(n.geom, ST_Point(p.lon, p.lat)) GROUP BY 1`);
  // The best bike facility within BIKE_NEAR_M of each intersection, from the latest DOT bike routes pull (sets:bikelanes).
  const bikeOf = new Map<number, [string, number | null]>();
  const bikeDir = paths.raw("socrata", BIKE_ID);
  // Pulled here too, so a runner that never ran sets:bikelanes doesn't publish an empty bike field (Nov 30, 1623Z).
  await pullBikeRoutes().catch((e: unknown) => log(`intersections: bike routes pull failed (${e instanceof Error ? e.message : String(e)}); using the latest on disk`));
  const bikeFile = (await readdir(bikeDir).catch(() => [] as string[])).filter((f) => f.endsWith(".geojson")).sort().pop();
  if (bikeFile) {
    const sp = (g: string) => `ST_Transform(${g}, 'EPSG:4326', 'EPSG:2263', always_xy := true)`;
    await d.run(`CREATE TEMP TABLE seg AS SELECT facilitycl c, year(TRY_CAST(instdate AS TIMESTAMP)) y, ${sp("geom")} g
      FROM ST_Read(${q(`${bikeDir}/${bikeFile}`)}) WHERE geom IS NOT NULL AND coalesce(status, 'Current') = 'Current' AND ret_date IS NULL`);
    const near = await d.all<{ i: number; c: string; y: number | null }>(`
      SELECT p.i, arg_min(s.c, ${BIKE_RANK_SQL}) c, arg_min(s.y, ${BIKE_RANK_SQL}) y
      FROM (SELECT i, ${sp("ST_Point(lon, lat)")} g FROM read_csv(${q(pts)}, header = true)) p
      JOIN seg s ON ST_DWithin(p.g, s.g, ${Math.round(BIKE_NEAR_M / 0.3048)}) GROUP BY 1`);
    for (const r of near) bikeOf.set(Number(r.i), [r.c, r.y == null ? null : Number(r.y)]);
    log(`intersections: ${bikeOf.size.toLocaleString()} within ${BIKE_NEAR_M} m of a bike route (${bikeFile})`);
  } else log("intersections: no bike routes pulled (run sets:bikelanes first); bike facility left empty");
  d.close();
  const ntaOf = new Map(placed.map((p) => [Number(p.i), p.nta]));
  // The rest of the blank boroughs come from where the crashes are.
  for (const [i, nta] of ntaOf) if (list[i]!.boro === "?" && NTA_BORO[nta.slice(0, 2)]) list[i]!.boro = NTA_BORO[nta.slice(0, 2)]!;

  const r5 = (v: number) => Math.round(v * 1e5) / 1e5;
  const recentFrom = thisYear - RECENT;
  /**
   * [on street, cross street, borough, lon, lat, NTA, [[year, crashes, injured, killed, ped injured, cyclist injured], ...],
   *  [bike class, install year] | null]. Bike class is DOT's facility class (I protected, II painted, III shared, L link) of the
   *  best route within BIKE_NEAR_M; null when none is that near or the intersection has no coordinates.
   */
  const enc = (x: Intersection, i: number) => [
    x.a, x.b, x.boro, x.ngeo ? r5(x.slon / x.ngeo) : null, x.ngeo ? r5(x.slat / x.ngeo) : null, ntaOf.get(i) ?? null,
    [...x.years].sort(([a], [b]) => a - b).map(([y, v]) => [y, ...v]),
    bikeOf.get(i) ?? null,
  ];
  const ranked = list.map((x, i) => ({ x, i, t: total(x, recentFrom) })).sort((a, b) => worstFirst(a.t, b.t));
  const byNta = new Map<string, typeof ranked>();
  for (const r of ranked) {
    const n = ntaOf.get(r.i) ?? "_";
    byNta.set(n, [...(byNta.get(n) ?? []), r]);
  }

  const store = openStore();
  const base = `intersections/${hash8(new TextEncoder().encode(JSON.stringify([stamp, list.length, ranked.slice(0, 50).map((r) => r.t), bikeFile ?? null, bikeOf.size, "corners-v1"])))}/`;
  for (const [n, rs] of byNta) await store.put(`${PUB}${base}nta/${n}.json`, JSON.stringify(rs.map((r) => enc(r.x, r.i))), "application/json");
  const corners = cornersOfPairs(list);
  await Promise.all(corners.map((c, i) => store.put(`${PUB}${base}corners/${i}.json`, JSON.stringify(c), "application/json")));
  const city = new Map<number, number[]>();
  for (const x of list) for (const [y, v] of x.years) city.set(y, (city.get(y) ?? CRASH_MEASURES.map(() => 0)).map((n, i) => n + v[i]!));
  const totals = { intersections: list.length, placed: ntaOf.size, unplaced: list.length - ntaOf.size };
  const index = {
    v: 1,
    as_of: { [COLLISIONS_ID]: stamp },
    measures: CRASH_MEASURES,
    /** The 8th row field: DOT bike facility class within this many metres. */
    bike_near_m: BIKE_NEAR_M,
    bike_classes: BIKE_CLASSES,
    ranked_from: recentFrom,
    /** The worst intersections citywide, by people killed then injured then crashes since ranked_from; same row shape as the NTA files. */
    top: ranked.slice(0, TOP).map((r) => enc(r.x, r.i)),
    /** NTA -> [intersections, crashes, injured, killed, ped injured, cyclist injured] since ranked_from. */
    nta: Object.fromEntries([...byNta].map(([n, rs]) => [n, [rs.length, ...rs.reduce((a, r) => a.map((v, i) => v + r.t[i]!), CRASH_MEASURES.map(() => 0))]])),
    /** Citywide by year, for crashes that name both streets: [[year, crashes, injured, killed, ped injured, cyclist injured], ...]. */
    city: [...city].sort(([a], [b]) => a - b).map(([y, v]) => [y, ...v]),
    totals,
  };
  await store.put(`${PUB}${base}index.json`, JSON.stringify(index), "application/json");

  const root = JSON.parse(new TextDecoder().decode((await store.get(PUB + "manifest.json"))!)) as { datasets: Record<string, unknown> };
  const v = await publishDataset(store, {
    dataset: "intersections",
    refreshed_at: new Date().toISOString(),
    source_updated_at: index.as_of,
    watermark: null,
    inputs: { [COLLISIONS_ID]: paths.raw("intersections", COLLISIONS_ID).replace(paths.raw(), "raw") },
    years: {},
    breaks: {},
    cubes: {},
    files: { index: `${base}index.json`, nta: `${base}nta/`, corners: `${base}corners/` },
    headline: totals,
    changes: { kind: "publish", summary: root.datasets.intersections ? `Collisions by intersection refreshed (${stamp})` : `${totals.intersections.toLocaleString("en-US")} intersections with their crashes since ${FIRST_YEAR}` },
  });
  log(`intersections: ${totals.intersections} intersections, ${totals.placed} placed in an NTA; ${v}`);
}
