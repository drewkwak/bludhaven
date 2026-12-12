// Flood layers (FEMA NFHL + DEP Stormwater Flood Maps) and flood map shapes (the `floodmap` set):
// pulls FEMA flood zones and DEP stormwater geodatabases (shared with lotfacts), and cuts FEMA,
// Sandy, and extreme stormwater shapes into 0.01° cells (@bludhaven/schema/floodmap).
import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import {
  encodeRing,
  FLOOD_CELL,
  FLOOD_KINDS,
  FLOOD_ORIGIN,
  floodCellCorner,
  floodCellKey,
  type FloodCell,
  type FloodIndex,
  type FloodKind,
  type FloodPolygon,
} from "@bludhaven/schema/floodmap";
import { config, paths } from "../config";
import { q, withSpatial } from "../duck";
import { cachedFetch, ok, patiently, sh, socrataHeaders, writeWithHash } from "../io/fetch";
import { log } from "../log";
import { pool } from "../publish/pool";
import { openStore, PUB, publishSet } from "../publish/publish";
import { assertExpected, type Expectations } from "../quality/expect";
import { LOTFACT_SOURCES, pull, stormLayer, stormSource } from "./lotfacts";

export { ok, patiently };

/** NYC's FIRM in the NFHL; the five boroughs share one DFIRM. */
export const NYC_DFIRM = "360497";
const BBOX = [-74.27, 40.49, -73.68, 40.92] as const;
const TILE = 0.06;

/** FEMA zone codes, worst first. "0.2%" is FEMA's shaded X (500-year floodplain). */
export const FEMA_RANK = ["VE", "V", "AE", "AO", "AH", "A", "0.2%"] as const;
export const femaCode = (zone: string | null, subtype: string | null) => {
  const z = (zone ?? "").trim().toUpperCase();
  if (z && z !== "X" && z !== "D" && !z.startsWith("OPEN")) return z;
  return /0\.2 PCT/i.test(subtype ?? "") ? "0.2%" : null;
};

/** Tiles covering the city, as west,south,east,north strings. */
export function femaTiles(size = TILE) {
  const out: string[] = [];
  for (let x = BBOX[0]; x < BBOX[2]; x += size)
    for (let y = BBOX[1]; y < BBOX[3]; y += size)
      out.push([x, y, Math.min(x + size, BBOX[2]), Math.min(y + size, BBOX[3])].map((v) => v.toFixed(4)).join(","));
  return out;
}

export const femaQuery = (bbox: string, offset: number) => ({
  where: `DFIRM_ID = '${NYC_DFIRM}' AND (SFHA_TF = 'T' OR ZONE_SUBTY LIKE '0.2 PCT%')`,
  geometry: bbox,
  geometryType: "esriGeometryEnvelope",
  inSR: "4326",
  outSR: "4326",
  spatialRel: "esriSpatialRelIntersects",
  outFields: "FLD_ZONE,ZONE_SUBTY,SFHA_TF,STATIC_BFE",
  returnGeometry: "true",
  geometryPrecision: "6",
  resultOffset: String(offset),
  resultRecordCount: "1000",
  f: "geojson",
});

/** A tile cut into its four quarters, for a tile FEMA's server won't answer whole. */
export function quarters(bbox: string) {
  const [x0, y0, x1, y1] = bbox.split(",").map(Number) as [number, number, number, number];
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  return [[x0, y0, mx, my], [mx, y0, x1, my], [x0, my, mx, y1], [mx, my, x1, y1]].map((b) => b.map((v) => v.toFixed(4)).join(","));
}

async function femaTile(bbox: string, depth = 0): Promise<unknown[]> {
  const got: unknown[] = [];
  try {
    for (let offset = 0; ; offset += 1000) {
      const u = new URL(config.fema.nfhlZones + "/query");
      for (const [k, v] of Object.entries(femaQuery(bbox, offset))) u.searchParams.set(k, v);
      type Body = { features?: unknown[]; properties?: { exceededTransferLimit?: boolean }; exceededTransferLimit?: boolean };
      const body = await patiently(
        `FEMA NFHL tile ${bbox} from ${offset}`,
        300_000,
        async (signal) => (await ok(await fetch(u, { signal })).json()) as Body,
        { attempts: depth < 2 ? 3 : 5 },
      );
      got.push(...(body.features ?? []));
      if (!(body.exceededTransferLimit || body.properties?.exceededTransferLimit) && (body.features?.length ?? 0) < 1000) return got;
    }
  } catch (e) {
    if (depth >= 2) throw e;
    log(`FEMA NFHL tile ${bbox}: fetching its quarters instead`);
    const out: unknown[] = [];
    for (const qt of quarters(bbox)) out.push(...(await femaTile(qt, depth + 1)));
    return out;
  }
}

/** FEMA's flood hazard zones over the city, as one GeoJSON file; pulled once a month. */
export async function pullFema() {
  const stamp = new Date().toISOString().slice(0, 7);
  const dir = paths.raw("fema", "nfhl");
  await mkdir(dir, { recursive: true });
  const file = `${dir}/${stamp}.geojson`;
  if (await Bun.file(file).exists()) return { file, stamp };
  const features: unknown[] = [];
  for (const bbox of femaTiles()) features.push(...(await femaTile(bbox)));
  await writeWithHash(file, JSON.stringify({ type: "FeatureCollection", features }));
  log(`fema: ${features.length} flood zone pieces`);
  return { file, stamp };
}

export const STORMWATER_ID = "9i7c-xyvv";
export const STORM_SCENARIOS = [
  { key: "limited_now", match: /Limited[ _]Flood.*Current/i, label: "Limited flood (1.77 in/hr), current sea levels" },
  { key: "moderate_now", match: /Moderate[ _]Flood.*Current/i, label: "Moderate flood (2.13 in/hr), current sea levels" },
  { key: "moderate_2050", match: /Moderate[ _]Flood.*2050/i, label: "Moderate flood (2.13 in/hr), 2050 sea level rise" },
  { key: "extreme_2080", match: /Extreme[ _]Flood.*2080/i, label: "Extreme flood (3.66 in/hr), 2080 sea level rise" },
] as const;

export const scenarioOf = (path: string) => STORM_SCENARIOS.findIndex((s) => s.match.test(path));

/** The Stormwater Flood Maps zip and the geodatabases inside it, by scenario. */
export async function pullStormwater() {
  const headers = socrataHeaders();
  type Meta = { viewLastModified?: number; rowsUpdatedAt?: number; createdAt: number };
  const meta = await patiently(`${STORMWATER_ID} metadata`, 60_000, async (signal) =>
    (await ok(await fetch(`${config.socrata.domain}/api/views/${STORMWATER_ID}.json`, { headers, signal })).json()) as Meta,
  );
  const stamp = new Date((meta.rowsUpdatedAt ?? meta.viewLastModified ?? meta.createdAt) * 1000).toISOString().slice(0, 10);
  const dir = paths.raw("socrata", STORMWATER_ID);
  const file = await cachedFetch(dir, `${stamp}.zip`, `${config.socrata.domain}/download/${STORMWATER_ID}/application%2Fzip`, {
    headers, timeoutMs: 900_000, attempts: 3, what: `${STORMWATER_ID} download`,
  });
  const names = (await sh(["unzip", "-Z1", file])).split("\n");
  const gdbs = [...new Set(names.map((n) => n.match(/^(.*?\.gdb)\//)?.[1]).filter((n): n is string => Boolean(n)))];
  const byScenario = STORM_SCENARIOS.map((_, i) => gdbs.find((g) => scenarioOf(g) === i) ?? null);
  const out = `${dir}/${stamp}`;
  if (!(await Bun.file(`${out}/.done`).exists())) {
    await sh(["unzip", "-o", "-q", file, "-d", out], { quiet: true });
    await Bun.write(`${out}/.done`, "");
  }
  return { file, stamp, gdbs: byScenario.map((g) => (g ? `${out}/${g}` : null)) };
}

export const SIMPLIFY = 2e-5;
export const MIN_AREA = 1.5e-9;

export const FLOODMAP_EXPECT: Expectations = {
  cells: { range: [800, 2_600], why: "rain flooding alone touches about 930 of the city's 0.01° cells (Dec 2026)" },
  a100_cells: { range: [150, 1_500], why: "FEMA's 1% zones run along every shore of the five boroughs" },
  sandy_cells: { range: [150, 1_500], why: "Sandy's surge reached every borough's shore" },
  rain_cells: { range: [600, 2_000], why: "the extreme scenario floods streets in every borough (about 930 cells, Dec 2026)" },
  mb: { range: [3, 80], why: "about 20 MB of integer steps; far more means the simplification failed" },
};

export const femaKindSql = (zone: string, sub: string) => `CASE
  WHEN upper(trim(coalesce(${zone}, ''))) NOT IN ('', 'X', 'D') AND upper(trim(${zone})) NOT LIKE 'OPEN%' THEN 'a100'
  WHEN ${sub} ILIKE '0.2 PCT%' THEN 'x500' END`;

export const stormCatSql = (col: string) => `coalesce(TRY_CAST(${col} AS INT), CASE
  WHEN ${col}::VARCHAR ILIKE 'nuisance%' THEN 1 WHEN ${col}::VARCHAR ILIKE 'deep%' THEN 2 WHEN ${col}::VARCHAR ILIKE '%tide%' THEN 3 END)`;

type Ring = [number, number][];
export const ringArea = (r: Ring) =>
  r.reduce((a, p, i) => { const n = r[(i + 1) % r.length]!; return a + p[0] * n[1] - n[0] * p[1]; }, 0);

export function encodeGeometry(
  g: { type: string; coordinates?: unknown; geometries?: { type: string; coordinates?: unknown }[] },
  corner: [number, number],
): FloodPolygon[] {
  if (g.type === "GeometryCollection") return (g.geometries ?? []).flatMap((x) => encodeGeometry(x, corner));
  const polys = (g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : []) as Ring[][];
  const out: FloodPolygon[] = [];
  for (const poly of polys) {
    const rings: number[][] = [];
    for (const [k, raw] of poly.entries()) {
      const r = raw.length > 1 && raw[0]![0] === raw.at(-1)![0] && raw[0]![1] === raw.at(-1)![1] ? raw.slice(0, -1) : raw;
      const e = encodeRing((k === 0) === (ringArea(r) > 0) ? r : [...r].reverse(), corner);
      if (e.length >= 6) rings.push(e);
      else if (k === 0) break;
    }
    if (rings.length) out.push(rings);
  }
  return out;
}

export async function buildFloodMap(opts: { accept?: boolean } = {}) {
  const fema = await pullFema();
  const sandy = await pull("sandy");
  const storm = await pullStormwater();
  const worst = STORM_SCENARIOS.length - 1;
  const gdb = storm.gdbs[worst];
  if (!gdb) throw new Error(`floodmap: no geodatabase for ${STORM_SCENARIOS[worst]!.key}`);

  const rows = await withSpatial(async (d) => {
    await d.run(`CREATE TEMP TABLE src (kind VARCHAR, geom GEOMETRY)`);
    await d.run(`INSERT INTO src SELECT k, ST_MakeValid(geom) FROM (SELECT ${femaKindSql("FLD_ZONE", "ZONE_SUBTY")} k, geom FROM ST_Read(${q(fema.file)}) WHERE geom IS NOT NULL) WHERE k IS NOT NULL`);
    await d.run(`INSERT INTO src SELECT 'sandy', ST_MakeValid(geom) FROM ST_Read(${q(sandy.file)}) WHERE geom IS NOT NULL`);
    const layer = await stormLayer(d, gdb);
    if (!layer) throw new Error(`floodmap: no readable polygon layer in ${gdb}`);
    const cat = layer.cols.find((c) => /categ/i.test(c.column_name)) ?? layer.cols.find((c) => /INT/i.test(c.column_type) && !/objectid|shape/i.test(c.column_name));
    if (!cat) throw new Error(`floodmap: no category column in ${layer.cols.map((c) => c.column_name).join(", ")}`);
    await d.run(`CREATE TEMP TABLE sw0 AS SELECT ${stormCatSql(`"${cat.column_name}"`)} c, ST_Force2D("${layer.geom}"::GEOMETRY) geom FROM ${stormSource(gdb, layer.name)} WHERE "${layer.geom}" IS NOT NULL`);
    const feet = ((await d.one<{ x: number }>(`SELECT max(ST_XMax(geom)) x FROM sw0`))?.x ?? 0) > 1000;
    const deg = (g: string) => (feet ? `ST_Transform(${g}, 'EPSG:2263', 'EPSG:4326', always_xy := true)` : g);
    await d.run(`INSERT INTO src SELECT 'rain', ST_MakeValid(${deg("geom")}) FROM sw0 WHERE c IS NOT NULL AND c > 0`);
    await d.run(`INSERT INTO src SELECT 'rain_deep', ST_MakeValid(${deg("geom")}) FROM sw0 WHERE c = 2`);
    const unknownCats = (await d.one<{ n: number }>(`SELECT count(*)::INT n FROM sw0 WHERE c IS NULL`))?.n ?? 0;
    if (unknownCats) log(`floodmap: ${unknownCats} stormwater features with a category this build can't read, left out`);
    const nx = Math.ceil(0.7 / FLOOD_CELL), ny = Math.ceil(0.5 / FLOOD_CELL);
    await d.run(`CREATE TEMP TABLE parts AS SELECT kind, unnest(ST_Dump(geom)).geom geom FROM src`);
    await d.run(`DELETE FROM parts WHERE geom IS NULL OR ST_IsEmpty(geom) OR ST_Area(geom) < ${MIN_AREA}`);
    await d.run(`CREATE TEMP TABLE grid AS SELECT i, j, ST_MakeEnvelope(${FLOOD_ORIGIN[0]} + i * ${FLOOD_CELL}, ${FLOOD_ORIGIN[1]} + j * ${FLOOD_CELL}, ${FLOOD_ORIGIN[0]} + (i + 1) * ${FLOOD_CELL}, ${FLOOD_ORIGIN[1]} + (j + 1) * ${FLOOD_CELL}) t FROM range(0, ${nx}) a(i), range(0, ${ny}) b(j)`);
    await d.run(`CREATE TEMP TABLE cut AS SELECT p.kind, g.i, g.j, ST_CollectionExtract(ST_SimplifyPreserveTopology(ST_Intersection(p.geom, g.t), ${SIMPLIFY}), 3) geom FROM parts p JOIN grid g ON ST_Intersects(p.geom, g.t)`);
    await d.run(`DELETE FROM cut WHERE geom IS NULL OR ST_IsEmpty(geom) OR ST_Area(geom) < ${MIN_AREA}`);
    return d.all<{ kind: FloodKind; i: number; j: number; g: string }>(`SELECT kind, i::INT i, j::INT j, ST_AsGeoJSON(geom)::VARCHAR g FROM cut ORDER BY i, j, kind`);
  });

  const cells = new Map<string, FloodCell>();
  const perKind = Object.fromEntries(FLOOD_KINDS.map((k) => [k, new Set<string>()])) as Record<FloodKind, Set<string>>;
  for (const r of rows) {
    const key = floodCellKey(r.i, r.j);
    const polys = encodeGeometry(typeof r.g === "string" ? JSON.parse(r.g) : r.g, floodCellCorner(r.i, r.j));
    if (!polys.length) continue;
    const cell = cells.get(key) ?? { v: 1, kinds: {} };
    (cell.kinds[r.kind] ??= []).push(...polys);
    cells.set(key, cell);
    perKind[r.kind].add(key);
  }
  const bodies = [...cells].sort(([a], [b]) => a.localeCompare(b)).map(([k, c]) => [k, JSON.stringify(c)] as const);
  const headline = {
    cells: cells.size,
    ...Object.fromEntries(FLOOD_KINDS.map((k) => [`${k}_cells`, perKind[k].size])),
    mb: Math.round(bodies.reduce((n, [, b]) => n + b.length, 0) / 1e5) / 10,
  };
  assertExpected("floodmap", headline, FLOODMAP_EXPECT, opts.accept);

  const store = openStore();
  const h = createHash("sha256");
  for (const [k, b] of bodies) h.update(k).update(b);
  const base = `floodmap/${h.digest("hex").slice(0, 8)}/`;
  await pool(bodies, ([k, b]) => store.put(`${PUB}${base}cells/${k}.json`, b, "application/json"), 16);
  const index: FloodIndex = { v: 1, as_of: { fema: fema.stamp, sandy: sandy.stamp, storm: storm.stamp }, cells: cells.size };
  await store.put(`${PUB}${base}index.json`, JSON.stringify(index), "application/json");
  const v = await publishSet(store, {
    dataset: "floodmap",
    source_updated_at: { fema_nfhl: fema.stamp, [LOTFACT_SOURCES.sandy.id]: sandy.stamp, [STORMWATER_ID]: storm.stamp },
    inputs: {
      fema_nfhl: fema.file.replace(paths.raw(), "raw"),
      [LOTFACT_SOURCES.sandy.id]: sandy.file.replace(paths.raw(), "raw"),
      [STORMWATER_ID]: storm.file.replace(paths.raw(), "raw"),
    },
    files: { index: `${base}index.json`, cells: `${base}cells/` },
    headline,
    changes: { kind: "publish", summary: `Flood zones, Sandy's surge and rain flooding in ${cells.size.toLocaleString("en-US")} map cells` },
  });
  log(`floodmap: ${cells.size} cells, ${headline.mb} MB; ${JSON.stringify(headline)}; ${v}`);
}
