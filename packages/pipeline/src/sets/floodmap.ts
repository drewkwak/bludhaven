// Flood map shapes (the `floodmap` set): the outlines behind a building's flood answer, so the page
// that gives the answer can draw it. FEMA's flood zones (the NFHL, as lotfacts reads them), the area
// Hurricane Sandy's surge reached in 2012 (NYC Open Data 5xsi-dfpx) and the worst of the city's
// stormwater flood maps (DEP 9i7c-xyvv: an extreme 3.66 in/hr downpour with 2080 sea levels; the
// milder scenarios lie inside it). Cut into cells (@bludhaven/schema/floodmap), simplified to about
// two meters and stored as integer steps, so a page reads a few small files.
import { createHash } from "node:crypto";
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
import { paths } from "../config";
import { Duck, q } from "../duck";
import { log } from "../log";
import { openStore, publishDataset, PUB } from "../publish/publish";
import { assertExpected, type Expectations } from "../quality/expect";
import { pullFema, pullStormwater, STORM_SCENARIOS, STORMWATER_ID } from "./flood";
import { LOTFACT_SOURCES, pull, stormLayer, stormSource } from "./lotfacts";

/** Simplification tolerance, degrees: about two meters, under a pixel on the closest map that draws these. */
export const SIMPLIFY = 2e-5;
/** Pieces smaller than this (square degrees, about 15 m²) are dropped: puddles no map can show. */
export const MIN_AREA = 1.5e-9;

export const FLOODMAP_EXPECT: Expectations = {
  cells: { range: [800, 2_600], why: "rain flooding alone touches about 930 of the city's 0.01° cells (Dec 2026)" },
  a100_cells: { range: [150, 1_500], why: "FEMA's 1% zones run along every shore of the five boroughs" },
  sandy_cells: { range: [150, 1_500], why: "Sandy's surge reached every borough's shore" },
  rain_cells: {
    range: [600, 2_000],
    why: "the extreme scenario floods streets in every borough (about 930 cells, Dec 2026)",
  },
  mb: { range: [3, 80], why: "about 20 MB of integer steps; far more means the simplification failed" },
};

/** FEMA's zone and subtype as a kind: the 1% zones, the 0.2% floodplain, or neither (lotfacts' femaCode). */
export const femaKindSql = (zone: string, sub: string) => `CASE
  WHEN upper(trim(coalesce(${zone}, ''))) NOT IN ('', 'X', 'D') AND upper(trim(${zone})) NOT LIKE 'OPEN%' THEN 'a100'
  WHEN ${sub} ILIKE '0.2 PCT%' THEN 'x500' END`;

/** DEP's flooding category as a number: 1 nuisance, 2 deep and contiguous, 3 future high tides. Read as a code or as its words. */
export const stormCatSql = (col: string) => `coalesce(TRY_CAST(${col} AS INT), CASE
  WHEN ${col}::VARCHAR ILIKE 'nuisance%' THEN 1 WHEN ${col}::VARCHAR ILIKE 'deep%' THEN 2 WHEN ${col}::VARCHAR ILIKE '%tide%' THEN 3 END)`;

type Ring = [number, number][];
/** Twice the signed area of a ring (positive when counter-clockwise in lon/lat). */
export const ringArea = (r: Ring) =>
  r.reduce((a, p, i) => {
    const n = r[(i + 1) % r.length]!;
    return a + p[0] * n[1] - n[0] * p[1];
  }, 0);

/**
 * A GeoJSON (Multi)Polygon as the cell's polygons. Outer rings are turned counter-clockwise and holes
 * clockwise, so a page can fill every polygon of a kind as one path with the nonzero rule: overlapping
 * pieces then fill once, and holes stay open. Rings that collapse to fewer than three points are dropped.
 */
export function encodeGeometry(
  g: { type: string; coordinates?: unknown; geometries?: { type: string; coordinates?: unknown }[] },
  corner: [number, number],
): FloodPolygon[] {
  // A cut can leave a collection (a polygon and the line where it touched the cell's edge): its polygons count.
  if (g.type === "GeometryCollection") return (g.geometries ?? []).flatMap((x) => encodeGeometry(x, corner));
  const polys = (g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : []) as Ring[][];
  const out: FloodPolygon[] = [];
  for (const poly of polys) {
    const rings: number[][] = [];
    for (const [k, raw] of poly.entries()) {
      // GeoJSON closes each ring; the page closes it with Z.
      const r =
        raw.length > 1 && raw[0]![0] === raw.at(-1)![0] && raw[0]![1] === raw.at(-1)![1] ? raw.slice(0, -1) : raw;
      const ccw = ringArea(r) > 0;
      const e = encodeRing((k === 0) === ccw ? r : [...r].reverse(), corner);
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

  const d = await Duck.open();
  await d.spatial();
  await d.run(`CREATE TEMP TABLE src (kind VARCHAR, geom GEOMETRY)`);
  await d.run(
    `INSERT INTO src SELECT k, ST_MakeValid(geom) FROM (SELECT ${femaKindSql("FLD_ZONE", "ZONE_SUBTY")} k, geom FROM ST_Read(${q(fema.file)}) WHERE geom IS NOT NULL) WHERE k IS NOT NULL`,
  );
  await d.run(
    `INSERT INTO src SELECT 'sandy', ST_MakeValid(geom) FROM ST_Read(${q(sandy.file)}) WHERE geom IS NOT NULL`,
  );
  const layer = await stormLayer(d, gdb);
  if (!layer) throw new Error(`floodmap: no readable polygon layer in ${gdb}`);
  const cat =
    layer.cols.find((c) => /categ/i.test(c.column_name)) ??
    layer.cols.find((c) => /INT/i.test(c.column_type) && !/objectid|shape/i.test(c.column_name));
  if (!cat) throw new Error(`floodmap: no category column in ${layer.cols.map((c) => c.column_name).join(", ")}`);
  await d.run(
    `CREATE TEMP TABLE sw0 AS SELECT ${stormCatSql(`"${cat.column_name}"`)} c, ST_Force2D("${layer.geom}"::GEOMETRY) geom FROM ${stormSource(gdb, layer.name)} WHERE "${layer.geom}" IS NOT NULL`,
  );
  // The maps ship in State Plane feet (EPSG:2263); anything already in degrees is left as is.
  const feet = ((await d.one<{ x: number }>(`SELECT max(ST_XMax(geom)) x FROM sw0`))?.x ?? 0) > 1000;
  const deg = (g: string) => (feet ? `ST_Transform(${g}, 'EPSG:2263', 'EPSG:4326', always_xy := true)` : g);
  await d.run(`INSERT INTO src SELECT 'rain', ST_MakeValid(${deg("geom")}) FROM sw0 WHERE c IS NOT NULL AND c > 0`);
  await d.run(`INSERT INTO src SELECT 'rain_deep', ST_MakeValid(${deg("geom")}) FROM sw0 WHERE c = 2`);
  const unknownCats = (await d.one<{ n: number }>(`SELECT count(*)::INT n FROM sw0 WHERE c IS NULL`))?.n ?? 0;
  if (unknownCats) log(`floodmap: ${unknownCats} stormwater features with a category this build can't read, left out`);

  // Each kind as its polygons, then cut on the cell grid; the join's R-tree finds the few cells a piece touches.
  const nx = Math.ceil(0.7 / FLOOD_CELL),
    ny = Math.ceil(0.5 / FLOOD_CELL);
  await d.run(`CREATE TEMP TABLE parts AS SELECT kind, unnest(ST_Dump(geom)).geom geom FROM src`);
  await d.run(`DELETE FROM parts WHERE geom IS NULL OR ST_IsEmpty(geom) OR ST_Area(geom) < ${MIN_AREA}`);
  await d.run(`CREATE TEMP TABLE grid AS SELECT i, j, ST_MakeEnvelope(${FLOOD_ORIGIN[0]} + i * ${FLOOD_CELL}, ${FLOOD_ORIGIN[1]} + j * ${FLOOD_CELL}, ${FLOOD_ORIGIN[0]} + (i + 1) * ${FLOOD_CELL}, ${FLOOD_ORIGIN[1]} + (j + 1) * ${FLOOD_CELL}) t
    FROM range(0, ${nx}) a(i), range(0, ${ny}) b(j)`);
  await d.run(`CREATE TEMP TABLE cut AS
    SELECT p.kind, g.i, g.j, ST_CollectionExtract(ST_SimplifyPreserveTopology(ST_Intersection(p.geom, g.t), ${SIMPLIFY}), 3) geom
    FROM parts p JOIN grid g ON ST_Intersects(p.geom, g.t)`);
  await d.run(`DELETE FROM cut WHERE geom IS NULL OR ST_IsEmpty(geom) OR ST_Area(geom) < ${MIN_AREA}`);
  const rows = await d.all<{ kind: FloodKind; i: number; j: number; g: string }>(
    `SELECT kind, i::INT i, j::INT j, ST_AsGeoJSON(geom)::VARCHAR g FROM cut ORDER BY i, j, kind`,
  );
  d.close();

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
  const bytes = bodies.reduce((n, [, b]) => n + b.length, 0);
  const headline = {
    cells: cells.size,
    ...Object.fromEntries(FLOOD_KINDS.map((k) => [`${k}_cells`, perKind[k].size])),
    mb: Math.round(bytes / 1e5) / 10,
  };
  assertExpected("floodmap", headline, FLOODMAP_EXPECT, opts.accept);

  const store = openStore();
  const h = createHash("sha256");
  for (const [k, b] of bodies) h.update(k).update(b);
  const base = `floodmap/${h.digest("hex").slice(0, 8)}/`;
  await Promise.all(
    Array.from({ length: 16 }, async (_, w) => {
      for (let i = w; i < bodies.length; i += 16)
        await store.put(`${PUB}${base}cells/${bodies[i]![0]}.json`, bodies[i]![1], "application/json");
    }),
  );
  const index: FloodIndex = {
    v: 1,
    as_of: { fema: fema.stamp, sandy: sandy.stamp, storm: storm.stamp },
    cells: cells.size,
  };
  await store.put(`${PUB}${base}index.json`, JSON.stringify(index), "application/json");
  const v = await publishDataset(store, {
    dataset: "floodmap",
    refreshed_at: new Date().toISOString(),
    source_updated_at: { fema_nfhl: fema.stamp, [LOTFACT_SOURCES.sandy.id]: sandy.stamp, [STORMWATER_ID]: storm.stamp },
    watermark: null,
    inputs: {
      fema_nfhl: fema.file.replace(paths.raw(), "raw"),
      [LOTFACT_SOURCES.sandy.id]: sandy.file.replace(paths.raw(), "raw"),
      [STORMWATER_ID]: storm.file.replace(paths.raw(), "raw"),
    },
    years: {},
    breaks: {},
    cubes: {},
    files: { index: `${base}index.json`, cells: `${base}cells/` },
    headline,
    changes: {
      kind: "publish",
      summary: `Flood zones, Sandy's surge and rain flooding in ${cells.size.toLocaleString("en-US")} map cells`,
    },
  });
  log(`floodmap: ${cells.size} cells, ${headline.mb} MB; ${JSON.stringify(headline)}; ${v}`);
}
