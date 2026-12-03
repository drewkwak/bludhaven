// Facts about where a tax lot sits, for comparing two homes: its zoned elementary, middle and high
// school (DOE school zones 2024–25), the nearest subway entrance (MTA), and the nearest park and the
// nearest large park (Parks Properties). One small file per tax block, like the building files, plus
// an index naming every zone, station and park the lot rows point at.
//
// Distances are straight-line metres from the lot's PLUTO point; a lot inside a park is 0 m from it.
import { mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { blockOf } from "@bludhaven/schema/building";
import { config, paths } from "../config";
import { Duck, q } from "../duck";
import { log } from "../log";
import { openStore, publishDataset, PUB } from "../publish/publish";
import { assertExpected, type Expectations } from "../quality/expect";
import { refPath } from "../sources/points/refs";
import { FOOTPRINTS } from "./footprints";
import { FEMA_RANK, femaCode, ok, patiently, pullFema, pullStormwater, STORM_SCENARIOS, STORMWATER_ID } from "./flood";

export const LOTFACT_SOURCES = {
  es: { domain: "nyc", id: "cmjf-yawu", name: "School Zones 2024-2025 (Elementary School)" },
  ms: { domain: "nyc", id: "t26j-jbq7", name: "School Zones 2024-2025 (Middle School)" },
  hs: { domain: "nyc", id: "ruu9-egea", name: "School Zones 2024-2025 (High School)" },
  parks: { domain: "nyc", id: "enfh-gkve", name: "Parks Properties" },
  subway: { domain: "nys", id: "i9wp-a4ja", name: "MTA Subway Entrances and Exits" },
  sandy: { domain: "nyc", id: "5xsi-dfpx", name: "Sandy Inundation Zone" },
} as const;

/** Park kinds a resident would call a park. Plazas, strips, malls, parkways, cemeteries and lots are left out. */
export const PARK_KINDS = ["Flagship Park", "Community Park", "Neighborhood Park", "Playground", "Jointly Operated Playground", "Nature Area", "Recreational Field/Courts", "Garden", "Waterfront Facility", "Historic House Park"];
/** A "large park" is at least this many acres. */
export const LARGE_PARK_ACRES = 10;
/** What the sources' own totals make believable (checked before upload). */
export const LOTFACT_EXPECT: Expectations = {
  lots: { range: [700_000, 900_000], why: "PLUTO has about 857,000 tax lots" },
  stations: { range: [420, 560], why: "the subway has about 496 GTFS stops (about 420 station complexes)" },
  stray_entrances: { range: [0, 20], why: "a few entrances filed under the wrong stop; more means the source changed its ids" },
  fema_1pct: { range: [15_000, 150_000], why: "FEMA's 1% zones hold tens of thousands of NYC lots" },
  storm_any: { range: [10_000, 400_000], why: "DEP's stormwater maps flood tens of thousands of lots in the extreme scenario" },
  sandy: { range: [30_000, 150_000], why: "Sandy's surge reached tens of thousands of NYC lots (about 88,700 buildings, per the city)" },
  sandy_part: { range: [0, 20_000], why: "campuses whose point stayed dry but a building did not: a small share of the lots Sandy reached" },
  storm_missing: { range: [0, 1], why: "DEP publishes four scenarios; one (Limited, current sea levels) is in a format GDAL can't read" },
};
/**
 * The pieces of a table's polygons on the STORM_TILE grid: each multipolygon split into polygons,
 * each cut by the grid squares it touches, keeping the `keep` columns. A point join against big
 * citywide shapes walks every vertex; against the pieces the join's R-tree finds a few small ones.
 */
export const tiledSql = (from: string, keep: string) => `
  WITH parts AS (SELECT ${keep}, unnest(ST_Dump(geom)).geom geom FROM ${from}),
  tiles AS (SELECT ST_MakeEnvelope(-74.3 + i * ${STORM_TILE}, 40.45 + j * ${STORM_TILE}, -74.3 + (i + 1) * ${STORM_TILE}, 40.45 + (j + 1) * ${STORM_TILE}) t
    FROM range(0, ${Math.ceil(0.7 / STORM_TILE)}) a(i), range(0, ${Math.ceil(0.5 / STORM_TILE)}) b(j))
  SELECT ${keep.split(",").map((k) => `p.${k.trim()}`).join(", ")}, ST_Intersection(p.geom, t.t) geom FROM parts p JOIN tiles t ON ST_Intersects(p.geom, t.t)`;

/**
 * A lot with this many buildings is also tested building by building for Sandy: one point stands for a
 * campus badly (Stuy Town's point is dry; its building by Avenue C took the surge, QA-207).
 */
export const MANY_BUILDINGS = 5;
/** Footprints asked for per request (the lot list goes in the URL). */
const FOOT_BATCH = 120;

/** A footprint's centre: the mean of its first outer ring's vertices (the closing vertex once). */
export function footCentre(geom: { type?: string; coordinates?: unknown } | null | undefined): [number, number] | null {
  const c = geom?.coordinates as number[][][][] | number[][][] | undefined;
  const ring = (geom?.type === "MultiPolygon" ? (c as number[][][][])?.[0]?.[0] : geom?.type === "Polygon" ? (c as number[][][])?.[0] : undefined) ?? [];
  const pts = ring.length > 1 && ring[0]![0] === ring.at(-1)![0] && ring[0]![1] === ring.at(-1)![1] ? ring.slice(0, -1) : ring;
  if (!pts.length) return null;
  return [pts.reduce((a, p) => a + p[0]!, 0) / pts.length, pts.reduce((a, p) => a + p[1]!, 0) / pts.length];
}

/** Each building's centre on lots with MANY_BUILDINGS or more (Building Footprints), kept under raw/. */
async function manyBuildingPoints(d: Duck): Promise<string> {
  const lots = (await d.all<{ bbl: string }>(`SELECT bbl FROM read_parquet(${q(refPath("bin_bbl"))}) WHERE bbl IS NOT NULL GROUP BY bbl HAVING count(*) >= ${MANY_BUILDINGS} ORDER BY bbl`)).map((r) => r.bbl);
  const headers: Record<string, string> = config.socrata.appToken ? { "X-App-Token": config.socrata.appToken } : {};
  const meta = await patiently(`${FOOTPRINTS} metadata`, 60_000, async (signal) => (await ok(await fetch(`${config.socrata.domain}/api/views/${FOOTPRINTS}.json`, { headers, signal })).json()) as { rowsUpdatedAt: number });
  const stamp = new Date(meta.rowsUpdatedAt * 1000).toISOString().slice(0, 10);
  const dir = paths.raw("lotfacts", "buildings");
  await mkdir(dir, { recursive: true });
  const file = `${dir}/${stamp}-${MANY_BUILDINGS}.csv`;
  if (await Bun.file(file).exists()) return file;
  const rows: string[] = ["bbl,lon,lat"];
  for (let i = 0; i < lots.length; i += FOOT_BATCH) {
    const u = new URL(`${config.socrata.domain}/resource/${FOOTPRINTS}.json`);
    u.searchParams.set("$select", "mappluto_bbl, the_geom");
    u.searchParams.set("$where", `mappluto_bbl in (${lots.slice(i, i + FOOT_BATCH).map((b) => `'${b}'`).join(",")})`);
    u.searchParams.set("$limit", "50000");
    type Row = { mappluto_bbl?: string; the_geom?: { type?: string; coordinates?: unknown } };
    const data = await patiently(`${FOOTPRINTS} batch ${i}`, 120_000, async (signal) => (await ok(await fetch(u, { headers, signal })).json()) as Row[]);
    for (const r of data) {
      const c = footCentre(r.the_geom);
      if (c && r.mappluto_bbl && /^[1-5]\d{9}$/.test(r.mappluto_bbl)) rows.push(`${r.mappluto_bbl},${c[0].toFixed(6)},${c[1].toFixed(6)}`);
    }
  }
  await Bun.write(file, rows.join("\n") + "\n");
  log(`lotfacts: ${rows.length - 1} building centres on ${lots.length} lots with ${MANY_BUILDINGS}+ buildings`);
  return file;
}

/** Stormwater polygons are cut on a grid this many degrees wide (~1 km) before the point join. */
export const STORM_TILE = 0.01;
/** Nothing farther than this counts as nearest (metres). */
export const MAX_DISTANCE = 5000;

/** The columns of each lot row, in order. Zone values are ids in index.zones; station and park ids are keys in index.stations / index.parks. */
export const LOTFACT_FIELDS = ["es", "ms", "hs", "station", "station_m", "park", "park_m", "large_park", "large_park_m", "fema", "storm", "sandy"] as const;

/** One subway entrance (MTA i9wp-a4ja): the GTFS stop it enters, its complex, name and routes. */
export interface Entrance { stop: string | null; complex: string; name: string; routes: string | null; lon: number; lat: number }
/** No one station's entrance lies this far from the middle of its others (metres); Times Sq's reach about 300 m. */
export const STATION_SPREAD_M = 600;
const median = (xs: number[]) => {
  const v = [...xs].sort((a, b) => a - b);
  return v.length % 2 ? v[(v.length - 1) / 2]! : (v[v.length / 2 - 1]! + v[v.length / 2]!) / 2;
};
/**
 * Stations by the GTFS stop each entrance enters, not by complex: the source files some entrances
 * under the wrong complex (a 34 St-Herald Sq stair under 14 St-Union Sq's id, Union Sq stairs under
 * Herald Sq's), and a complex keyed by its first row took that row's name for the whole. Each
 * station is [name, daytime routes, lon, lat]: the name most of its entrances carry, every route
 * they list, and their median point. An entrance farther from that point than any station's reach
 * is filed under the wrong stop too: it is left out (`kept` holds the rest) and named in `stray`.
 */
export function stationsOf(ents: readonly Entrance[]) {
  const keyOf = (e: Entrance) => e.stop?.trim() || `c${e.complex}`;
  const by = new Map<string, Entrance[]>();
  for (const e of ents) by.set(keyOf(e), [...(by.get(keyOf(e)) ?? []), e]);
  const stations: Record<string, [string, string, number, number]> = {};
  const kept: Entrance[] = [];
  const stray: string[] = [];
  for (const [k, all] of by) {
    const [cx, cy] = toXY(median(all.map((e) => e.lon)), median(all.map((e) => e.lat)));
    const off = (e: Entrance) => { const [x, y] = toXY(e.lon, e.lat); return Math.hypot(x - cx, y - cy); };
    const es = all.filter((e) => off(e) <= STATION_SPREAD_M);
    for (const e of all) if (off(e) > STATION_SPREAD_M) stray.push(`${k} ${e.name} (${Math.round(off(e))} m off)`);
    if (!es.length) continue;
    const names = new Map<string, number>();
    for (const e of es) names.set(e.name, (names.get(e.name) ?? 0) + 1);
    const name = [...names].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]![0];
    const routes = [...new Set(es.flatMap((e) => (e.routes ?? "").split(" ")).filter(Boolean))].sort().join(" ");
    stations[k] = [name, routes, Math.round(median(es.map((e) => e.lon)) * 1e5) / 1e5, Math.round(median(es.map((e) => e.lat)) * 1e5) / 1e5];
    kept.push(...es);
  }
  return { stations, keyOf, kept, stray };
}

// ── nearest-point search on a grid (metres on a local plane; fine at city scale) ───────────────────
const KX = 111_320 * Math.cos((40.7 * Math.PI) / 180), KY = 110_950;
export const toXY = (lon: number, lat: number): [number, number] => [(lon + 74.3) * KX, (lat - 40.45) * KY];

export class Grid<T> {
  private cells = new Map<string, { x: number; y: number; v: T }[]>();
  constructor(private readonly size: number) {}
  add(x: number, y: number, v: T) {
    const k = `${Math.floor(x / this.size)}:${Math.floor(y / this.size)}`;
    const c = this.cells.get(k);
    if (c) c.push({ x, y, v });
    else this.cells.set(k, [{ x, y, v }]);
  }
  /** The nearest value within max metres, or null. Rings widen until no closer point can exist. */
  nearest(x: number, y: number, max: number): { v: T; d: number } | null {
    const cx = Math.floor(x / this.size), cy = Math.floor(y / this.size);
    let best = null as { v: T; d: number } | null;
    for (let r = 0; r * this.size <= max + this.size; r++) {
      for (let i = cx - r; i <= cx + r; i++)
        for (let j = cy - r; j <= cy + r; j++) {
          if (Math.max(Math.abs(i - cx), Math.abs(j - cy)) !== r) continue;
          for (const p of this.cells.get(`${i}:${j}`) ?? []) {
            const d = Math.hypot(p.x - x, p.y - y);
            if (d <= max && (!best || d < best.d)) best = { v: p.v, d };
          }
        }
      // Any point in ring r+1 is at least r * size away.
      if (best && best.d <= r * this.size) break;
    }
    return best;
  }
}

export async function pull(key: keyof typeof LOTFACT_SOURCES) {
  const s = LOTFACT_SOURCES[key];
  const domain = s.domain === "nys" ? config.socrata.nysDomain : config.socrata.domain;
  const headers: Record<string, string> = config.socrata.appToken ? { "X-App-Token": config.socrata.appToken } : {};
  const meta = await patiently(`${s.id} metadata`, 60_000, async (signal) => (await ok(await fetch(`${domain}/api/views/${s.id}.json`, { headers, signal })).json()) as { rowsUpdatedAt: number });
  const stamp = new Date(meta.rowsUpdatedAt * 1000).toISOString().slice(0, 10);
  const dir = paths.raw("socrata", s.id);
  await mkdir(dir, { recursive: true });
  const file = `${dir}/${stamp}.geojson`;
  if (!(await Bun.file(file).exists())) {
    const body = await patiently(`${s.id} download`, 600_000, async (signal) => new Uint8Array(await ok(await fetch(`${domain}/resource/${s.id}.geojson?$limit=100000`, { headers, signal, timeout: false })).arrayBuffer()), { attempts: 3 });
    await Bun.write(file, body);
    await Bun.write(`${file}.sha256`, createHash("sha256").update(body).digest("hex") + "\n");
  }
  return { file, stamp };
}

/** Eight hex of the sha256 over some header strings and every block's key and body, in order. */
export function contentHash(head: string[], blocks: [string, unknown][]) {
  const h = createHash("sha256");
  for (const x of head) h.update(x).update("\n");
  for (const [k, v] of blocks) h.update(k).update("\t").update(JSON.stringify(v)).update("\n");
  return h.digest("hex").slice(0, 8);
}

/** Points along every line in a GeoJSON (Multi)LineString's coordinates, no further apart than `step` degrees. */
export function densify(g: { coordinates: unknown }, step: number): [number, number][] {
  const out: [number, number][] = [];
  const isPt = (c: unknown): c is [number, number] => Array.isArray(c) && typeof c[0] === "number";
  const lines = (c: unknown): [number, number][][] => (Array.isArray(c) && isPt(c[0]) ? [c as [number, number][]] : Array.isArray(c) ? c.flatMap(lines) : []);
  for (const line of lines(g.coordinates)) {
    for (let i = 0; i < line.length; i++) {
      const a = line[i]!;
      out.push([a[0], a[1]]);
      const b = line[i + 1];
      if (!b) continue;
      const n = Math.max(0, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step - 1e-9) - 1);
      for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / (n + 1), a[1] + ((b[1] - a[1]) * k) / (n + 1)]);
    }
  }
  return out;
}

/** The first layer of a file geodatabase that has a geometry column and rows, with its columns; null if none can be read. */
export async function stormLayer(d: Duck, gdb: string) {
  let names: (string | null)[] = [];
  try {
    const meta = await d.all<{ layers: { name: string }[] }>(`SELECT layers FROM st_read_meta(${q(gdb)})`);
    names = meta.flatMap((m) => (m.layers ?? []).map((l) => l.name));
  } catch (e) {
    log(`lotfacts: st_read_meta failed on ${gdb}: ${(e as Error).message.slice(0, 200)}`);
  }
  // st_read_meta lists no layers for DEP's geodatabases (DuckDB 2.0), so also try the layer named
  // after the folder, then the default layer.
  const base = gdb.split("/").pop()!.replace(/\.gdb$/i, "");
  for (const name of new Set([...names, base, null])) {
    const src = stormSource(gdb, name);
    try {
      const cols = await d.all<{ column_name: string; column_type: string }>(`DESCRIBE SELECT * FROM ${src} LIMIT 0`);
      // The geometry column is "geom" or ESRI's "Shape", whichever is a GEOMETRY.
      const geom = cols.find((c) => /^GEOMETRY/i.test(c.column_type))?.column_name;
      if (!geom) continue;
      const n = (await d.one<{ n: number }>(`SELECT count(*)::INT n FROM ${src}`))?.n ?? 0;
      if (n > 0) return { name, cols, geom };
      log(`lotfacts: ${gdb} layer ${name ?? "(default)"} has no rows (an ESRI-compressed table GDAL can't read?)`);
    } catch { /* try the next layer */ }
  }
  return null;
}

/** ST_Read of one layer, or the default layer when name is null. */
export const stormSource = (gdb: string, name: string | null) => (name ? `ST_Read(${q(gdb)}, layer := ${q(name)})` : `ST_Read(${q(gdb)})`);

export async function buildLotFacts(opts: { accept?: boolean } = {}) {
  const src = Object.fromEntries(await Promise.all((Object.keys(LOTFACT_SOURCES) as (keyof typeof LOTFACT_SOURCES)[]).map(async (k) => [k, await pull(k)] as const))) as Record<keyof typeof LOTFACT_SOURCES, { file: string; stamp: string }>;
  const store = openStore();
  const d = await Duck.open();
  await d.spatial();

  await d.run(`CREATE TEMP TABLE lots AS SELECT bbl, lat, lon, ST_Point(lon, lat) g FROM read_parquet(${q(refPath("pluto_bbl"))})
    WHERE lat BETWEEN 40.4 AND 41.0 AND lon BETWEEN -74.3 AND -73.6`);

  // School zones: each lot's zone polygon(s); a lot on a shared edge takes the lowest id.
  const zones: Record<string, Record<string, [string | null, string | null]>> = {};
  for (const lvl of ["es", "ms", "hs"] as const) {
    const idCol = lvl === "es" ? "esid_no" : lvl === "ms" ? "msid_no" : "hsid_no";
    await d.run(`CREATE TEMP TABLE z_${lvl} AS SELECT CAST(TRY_CAST(${idCol} AS DOUBLE) AS INT)::VARCHAR id, nullif(trim(dbn), '') dbn, nullif(trim(remarks), '') remarks, ST_MakeValid(geom) geom
      FROM ST_Read(${q(src[lvl].file)}) WHERE geom IS NOT NULL`);
    zones[lvl] = Object.fromEntries((await d.all<{ id: string; dbn: string | null; remarks: string | null }>(`SELECT id, dbn, remarks FROM z_${lvl} ORDER BY TRY_CAST(id AS INT)`)).map((z) => [z.id, [z.dbn, z.remarks]]));
    await d.run(`CREATE TEMP TABLE l_${lvl} AS SELECT l.bbl, min(TRY_CAST(z.id AS INT))::VARCHAR id FROM lots l JOIN z_${lvl} z ON ST_Contains(z.geom, l.g) GROUP BY l.bbl`);
  }

  // Parks: lots inside one, and points along every park's edge for the nearest search.
  await d.run(`CREATE TEMP TABLE parks AS SELECT gispropnum id, any_value(coalesce(nullif(trim(signname), ''), nullif(trim(name311), ''))) name, any_value(TRY_CAST(acres AS DOUBLE)) acres,
      any_value(typecategory) kind, ST_MakeValid(ST_Union_Agg(geom)) geom
    FROM ST_Read(${q(src.parks.file)}) WHERE geom IS NOT NULL AND typecategory IN (${PARK_KINDS.map(q).join(",")}) AND coalesce(retired::VARCHAR, 'false') <> 'true'
    GROUP BY gispropnum`);
  const parkIndex = Object.fromEntries((await d.all<{ id: string; name: string | null; acres: number | null; kind: string; lon: number; lat: number }>(`
    SELECT id, name, round(acres, 2) acres, kind, round(ST_X(ST_PointOnSurface(geom)), 5) lon, round(ST_Y(ST_PointOnSurface(geom)), 5) lat FROM parks ORDER BY id`))
    .map((p) => [p.id, [p.name, p.acres, p.kind, p.lon, p.lat]]));
  const inside = await d.all<{ bbl: string; id: string; large: string | null }>(`SELECT l.bbl, arg_max(p.id, p.acres) id, arg_max(p.id, p.acres) FILTER (WHERE p.acres >= ${LARGE_PARK_ACRES}) large
    FROM lots l JOIN parks p ON ST_Contains(p.geom, l.g) GROUP BY l.bbl`);
  // Edge points about every 20 m (0.0002° is ~17–22 m here), densified here: DuckDB spatial has no ST_Segmentize.
  const rings = await d.all<{ id: string; acres: number | null; gj: string }>(`SELECT id, acres, ST_AsGeoJSON(ST_Boundary(geom)) gj FROM parks`);
  const edge = rings.flatMap((r) => densify(JSON.parse(r.gj) as { coordinates: unknown }, 0.0002).map(([lon, lat]) => ({ id: r.id, acres: r.acres, lon, lat })));
  const near = new Grid<string>(250), nearLarge = new Grid<string>(500);
  for (const p of edge) {
    const [x, y] = toXY(p.lon, p.lat);
    near.add(x, y, p.id);
    if ((p.acres ?? 0) >= LARGE_PARK_ACRES) nearLarge.add(x, y, p.id);
  }

  // Subway: entrances that let people in, by the station each one enters.
  const ents = await d.all<Entrance>(`
    SELECT gtfs_stop_id stop, complex_id complex, stop_name name, daytime_routes routes, TRY_CAST(entrance_longitude AS DOUBLE) lon, TRY_CAST(entrance_latitude AS DOUBLE) lat
    FROM ST_Read(${q(src.subway.file)}) WHERE upper(entry_allowed) = 'YES' AND TRY_CAST(entrance_latitude AS DOUBLE) IS NOT NULL`);
  const { stations, keyOf, kept, stray } = stationsOf(ents);
  if (stray.length) log(`lotfacts: ${stray.length} subway entrances left out, over ${STATION_SPREAD_M} m from their stop's others: ${stray.join("; ")}`);
  const subway = new Grid<string>(250);
  for (const e of kept) {
    const [x, y] = toXY(e.lon, e.lat);
    subway.add(x, y, keyOf(e));
  }

  // Flood: FEMA's worst zone at the lot's point, and the stormwater category in each scenario.
  const fema = await pullFema();
  await d.run(`CREATE TEMP TABLE fz AS SELECT FLD_ZONE zone, ZONE_SUBTY sub, ST_MakeValid(geom) geom FROM ST_Read(${q(fema.file)}) WHERE geom IS NOT NULL`);
  const femaRows = await d.all<{ bbl: string; zone: string | null; sub: string | null }>(`SELECT l.bbl, z.zone, z.sub FROM lots l JOIN fz z ON ST_Contains(z.geom, l.g)`);
  const femaOf = new Map<string, string>();
  for (const r of femaRows) {
    const c = femaCode(r.zone, r.sub);
    const was = femaOf.get(r.bbl);
    if (c && (!was || FEMA_RANK.indexOf(c as (typeof FEMA_RANK)[number]) < FEMA_RANK.indexOf(was as (typeof FEMA_RANK)[number]))) femaOf.set(r.bbl, c);
  }
  const storm = await pullStormwater();
  const stormOf = new Map<string, number[]>();
  const stormCats: Record<string, string[]> = {};
  const stormMissing: string[] = [];
  for (const [i, gdb] of storm.gdbs.entries()) {
    if (!gdb) { log(`lotfacts: no geodatabase for ${STORM_SCENARIOS[i]!.key}`); stormMissing.push(STORM_SCENARIOS[i]!.key); continue; }
    // The default layer may have no geometry: use the first layer that has one. A scenario that can't be
    // read is skipped (its storm value stays 0) so the rest of the lot facts still ship.
    const layer = await stormLayer(d, gdb);
    if (!layer) { log(`lotfacts: stormwater ${STORM_SCENARIOS[i]!.key} skipped: no readable polygon layer in ${gdb}`); stormMissing.push(STORM_SCENARIOS[i]!.key); continue; }
    const src = stormSource(gdb, layer.name);
    const cols = layer.cols;
    const cat = cols.find((c) => /categ/i.test(c.column_name)) ?? cols.find((c) => /INT/i.test(c.column_type) && !/objectid|shape/i.test(c.column_name));
    if (!cat) { log(`lotfacts: stormwater ${STORM_SCENARIOS[i]!.key} skipped: no category column in ${cols.map((c) => c.column_name).join(", ")}`); stormMissing.push(STORM_SCENARIOS[i]!.key); continue; }
    log(`lotfacts: stormwater ${STORM_SCENARIOS[i]!.key} from layer ${layer.name ?? "(default)"} by ${cat.column_name}`);
    // The maps ship in State Plane feet (EPSG:2263); anything already in degrees is left as is.
    await d.run(`CREATE OR REPLACE TEMP TABLE sw0 AS SELECT TRY_CAST("${cat.column_name}" AS INT) c, "${layer.geom}"::GEOMETRY geom FROM ${src} WHERE "${layer.geom}" IS NOT NULL`);
    const feet = ((await d.one<{ x: number }>(`SELECT max(ST_XMax(geom)) x FROM sw0`))?.x ?? 0) > 1000;
    await d.run(`CREATE OR REPLACE TEMP TABLE sw1 AS SELECT c, ST_MakeValid(${feet ? "ST_Transform(geom, 'EPSG:2263', 'EPSG:4326', always_xy := true)" : "geom"}) geom FROM sw0`);
    // Each category is one citywide multipolygon, so a point test walks millions of vertices: split
    // it into its polygons, then cut those on a ~1 km grid, so the join's R-tree finds small pieces.
    await d.run(`CREATE OR REPLACE TEMP TABLE sw AS ${tiledSql("sw1", "c")}`);
    await d.run(`DELETE FROM sw WHERE geom IS NULL OR ST_IsEmpty(geom)`);
    log(`lotfacts: stormwater ${STORM_SCENARIOS[i]!.key}: ${(await d.one<{ n: number }>(`SELECT count(*)::INT n FROM sw`))?.n ?? 0} pieces`);
    stormCats[STORM_SCENARIOS[i]!.key] = (await d.all<{ c: number }>(`SELECT DISTINCT c FROM sw ORDER BY c`)).map((r) => String(r.c));
    for (const r of await d.all<{ bbl: string; c: number }>(`SELECT l.bbl, max(s.c) c FROM lots l JOIN sw s ON ST_Contains(s.geom, l.g) GROUP BY l.bbl`)) {
      const a = stormOf.get(r.bbl) ?? STORM_SCENARIOS.map(() => 0);
      a[i] = r.c;
      stormOf.set(r.bbl, a);
    }
  }

  // Sandy: lots inside the 2012 surge's mapped extent (NYC OEM / USGS, field-verified).
  await d.run(`CREATE TEMP TABLE sz1 AS SELECT 1 k, ST_MakeValid(geom) geom FROM ST_Read(${q(src.sandy.file)}) WHERE geom IS NOT NULL`);
  await d.run(`CREATE TEMP TABLE sz AS ${tiledSql("sz1", "k")}`);
  await d.run(`DELETE FROM sz WHERE geom IS NULL OR ST_IsEmpty(geom)`);
  const sandyLots = new Set((await d.all<{ bbl: string }>(`SELECT DISTINCT l.bbl FROM lots l JOIN sz s ON ST_Contains(s.geom, l.g)`)).map((r) => r.bbl));
  log(`lotfacts: Sandy inundation zone holds ${sandyLots.size.toLocaleString()} lots`);
  // A campus whose point stayed dry can still have buildings the surge reached: those lots are 2.
  const bpts = await manyBuildingPoints(d);
  const sandyPart = new Set((await d.all<{ bbl: string }>(`SELECT DISTINCT b.bbl FROM (SELECT bbl::VARCHAR bbl, ST_Point(lon, lat) g FROM read_csv(${q(bpts)}, types = {'bbl': 'VARCHAR'})) b JOIN sz s ON ST_Contains(s.geom, b.g)`)).map((r) => r.bbl).filter((b) => !sandyLots.has(b)));
  log(`lotfacts: Sandy reached some buildings of ${sandyPart.size.toLocaleString()} more lots`);

  const lots = await d.all<{ bbl: string; lon: number; lat: number; es: string | null; ms: string | null; hs: string | null }>(`
    SELECT l.bbl, l.lon, l.lat, e.id es, m.id ms, h.id hs FROM lots l LEFT JOIN l_es e USING (bbl) LEFT JOIN l_ms m USING (bbl) LEFT JOIN l_hs h USING (bbl) ORDER BY l.bbl`);
  d.close();
  const inPark = new Map(inside.map((r) => [r.bbl, r]));
  const blocks = new Map<string, Record<string, unknown[]>>();
  for (const l of lots) {
    const [x, y] = toXY(l.lon, l.lat);
    const st = subway.nearest(x, y, MAX_DISTANCE);
    const ip = inPark.get(l.bbl);
    const pk = ip ? { v: ip.id, d: 0 } : near.nearest(x, y, MAX_DISTANCE);
    const lg = ip?.large ? { v: ip.large, d: 0 } : nearLarge.nearest(x, y, MAX_DISTANCE);
    const row = [l.es, l.ms, l.hs, st?.v ?? null, st ? Math.round(st.d) : null, pk?.v ?? null, pk ? Math.round(pk.d) : null, lg?.v ?? null, lg ? Math.round(lg.d) : null,
      femaOf.get(l.bbl) ?? null, stormOf.get(l.bbl) ?? null, sandyLots.has(l.bbl) ? 1 : sandyPart.has(l.bbl) ? 2 : 0];
    const b = blocks.get(blockOf(l.bbl)) ?? {};
    b[l.bbl] = row;
    blocks.set(blockOf(l.bbl), b);
  }

  const femaVals = [...femaOf.values()];
  assertExpected("lotfacts", {
    lots: lots.length,
    stations: Object.keys(stations).length,
    stray_entrances: stray.length,
    fema_1pct: femaVals.filter((c) => c !== "0.2%").length,
    storm_any: stormOf.size,
    storm_missing: stormMissing.length,
    sandy: sandyLots.size,
    sandy_part: sandyPart.size,
  }, LOTFACT_EXPECT, opts.accept);

  const list = [...blocks];
  // The path follows the content, not just the inputs: a code fix with the same sources must land
  // on a new path, or a "missing keys only" upload keeps the old files behind the new manifest.
  const set = contentHash([[...Object.values(src).map((s) => s.stamp), fema.stamp, storm.stamp].join("|"), JSON.stringify([stormCats, stormMissing, stations, parkIndex, zones])], list);
  const base = `lotfacts/${set}/`;
  await Promise.all(Array.from({ length: 16 }, async (_, w) => {
    for (let i = w; i < list.length; i += 16) await store.put(`${PUB}${base}lots/${list[i]![0]}.json`, JSON.stringify({ v: 1, lots: list[i]![1] }), "application/json");
  }));
  const index = {
    v: 1,
    fields: LOTFACT_FIELDS,
    as_of: { ...Object.fromEntries(Object.entries(src).map(([k, s]) => [LOTFACT_SOURCES[k as keyof typeof LOTFACT_SOURCES].id, s.stamp])), fema_nfhl: fema.stamp, [STORMWATER_ID]: storm.stamp },
    /** Zone id -> [DBN or DBNs (comma-separated), DOE's remark]. */
    zones,
    /** Station (GTFS stop id) -> [name, daytime routes, lon, lat]. */
    stations,
    /** Park property number -> [name, acres, kind, lon, lat]. */
    parks: parkIndex,
    large_park_acres: LARGE_PARK_ACRES,
    /** fema: FEMA zone at the lot's point, worst first: VE/V (coastal 1%, waves), AE/AO/AH/A (1%), "0.2%" (500-year); null outside. */
    fema_zones: FEMA_RANK,
    /** sandy: 1 when the lot's point is inside Hurricane Sandy's 2012 surge extent; 2 when it isn't but the centre of
     * one of its buildings is (lots with MANY_BUILDINGS or more); else 0. */
    sandy_source: LOTFACT_SOURCES.sandy.id,
    /** storm: one number per scenario, in this order; 0 = no flooding, else DEP's flooding category in that scenario (see storm_categories). */
    storm_scenarios: STORM_SCENARIOS.map((s) => [s.key, s.label]),
    storm_categories: stormCats,
    /** Scenarios that couldn't be read this build: their storm values are unknown, not "no flooding". */
    storm_missing: stormMissing,
  };
  await store.put(`${PUB}${base}index.json`, JSON.stringify(index), "application/json");
  const zoned = lots.filter((l) => l.es).length;
  const root = JSON.parse(new TextDecoder().decode((await store.get(PUB + "manifest.json"))!)) as { datasets: Record<string, unknown> };
  const v = await publishDataset(store, {
    dataset: "lotfacts",
    refreshed_at: new Date().toISOString(),
    source_updated_at: index.as_of,
    watermark: null,
    inputs: { ...Object.fromEntries(Object.entries(src).map(([k, s]) => [LOTFACT_SOURCES[k as keyof typeof LOTFACT_SOURCES].id, s.file.replace(paths.raw(), "raw")])), fema_nfhl: fema.file.replace(paths.raw(), "raw"), [STORMWATER_ID]: storm.file.replace(paths.raw(), "raw") },
    years: {},
    breaks: {},
    cubes: {},
    files: { index: `${base}index.json`, lots: `${base}lots/` },
    headline: { lots: lots.length, blocks: blocks.size, zoned_elementary: zoned, fema_1pct: [...femaOf.values()].filter((c) => c !== "0.2%").length, fema_02pct: [...femaOf.values()].filter((c) => c === "0.2%").length, storm_any: stormOf.size, sandy: sandyLots.size, sandy_part: sandyPart.size, stations: Object.keys(stations).length, parks: Object.keys(parkIndex).length },
    changes: { kind: "publish", summary: root.datasets.lotfacts ? "Lot facts refreshed" : `School zones, nearest subway and nearest park for ${lots.length.toLocaleString("en-US")} tax lots` },
  });
  log(`lotfacts: ${lots.length.toLocaleString()} lots in ${blocks.size.toLocaleString()} blocks, ${zoned.toLocaleString()} in an elementary zone, ${Object.keys(stations).length} stations, ${Object.keys(parkIndex).length} parks; ${v}`);
}
