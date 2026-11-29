// Land area per place, water left out, and how much of it is park: the denominators behind "per km²"
// and "most walkable areas with parks".
//
// Tracts and boroughs are DCP's shoreline-clipped shapes, NTAs the 2020 NTAs, ZIPs the ZCTAs clipped
// to the shoreline (the same shapes the map draws). Areas are taken in New York State Plane (Long
// Island, EPSG:2263, US feet). Park land is NYC Parks properties, unioned and cut to each place.
import { mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { config, paths } from "../config";
import { Duck, q } from "../duck";
import { latestBoundaries } from "../geo/fetch";
import { log } from "../log";
import { openStore, publishDataset, putHashed } from "../publish/publish";

export const PARKS_PROPERTIES = "enfh-gkve";
/** Square US survey feet in a square kilometre. */
export const SQFT_PER_KM2 = 1 / (0.3048006096 ** 2 * 1e-6);
export const km2 = (sqft: number) => Math.round((sqft / SQFT_PER_KM2) * 1e4) / 1e4;
/** Park share of land, 0 to 1, three places. */
export const share = (park: number, land: number) => (land > 0 ? Math.round(Math.min(1, park / land) * 1000) / 1000 : 0);

async function pullParks() {
  const dir = paths.raw("parks", PARKS_PROPERTIES);
  await mkdir(dir, { recursive: true });
  const headers: Record<string, string> = config.socrata.appToken ? { "X-App-Token": config.socrata.appToken } : {};
  const meta = (await (await fetch(`${config.socrata.domain}/api/views/${PARKS_PROPERTIES}.json`, { headers })).json()) as { rowsUpdatedAt: number };
  const stamp = new Date(meta.rowsUpdatedAt * 1000).toISOString().slice(0, 10);
  const file = `${dir}/${stamp}.geojson`;
  if (!(await Bun.file(file).exists())) {
    const res = await fetch(`${config.socrata.domain}/resource/${PARKS_PROPERTIES}.geojson?$limit=50000`, { headers, signal: AbortSignal.timeout(600_000) });
    if (!res.ok) throw new Error(`${PARKS_PROPERTIES}: HTTP ${res.status}`);
    const body = new Uint8Array(await res.arrayBuffer());
    await Bun.write(file, body);
    await Bun.write(`${file}.sha256`, createHash("sha256").update(body).digest("hex") + "\n");
    log(`area: fetched parks properties, ${(body.byteLength / 1e6).toFixed(1)} MB`);
  }
  return { file, stamp };
}

export async function buildArea() {
  const b = await latestBoundaries();
  const parks = await pullParks();
  const gpkg = q(`${config.rentMapDir}/boundaries.gpkg`);
  const d = await Duck.open();
  try {
    await d.spatial();
    const sp = (g: string) => `ST_Transform(${g}, 'EPSG:4326', 'EPSG:2263', always_xy := true)`;
    await d.run(`CREATE TEMP TABLE boro AS SELECT
        CASE borocode WHEN '1' THEN '36061' WHEN '2' THEN '36005' WHEN '3' THEN '36047' WHEN '4' THEN '36081' ELSE '36085' END geo_id,
        ${sp("ST_MakeValid(geom)")} geom FROM ST_Read(${q(b.borough)})`);
    await d.run(`CREATE TEMP TABLE city AS SELECT ST_Union_Agg(geom) geom FROM boro`);
    await d.run(`CREATE TEMP TABLE place AS
      SELECT 'tract' k, geoid geo_id, ${sp("ST_MakeValid(geom)")} geom FROM ST_Read(${q(b.tract2020)})
      UNION ALL SELECT 'nta', geo_id, ${sp("ST_MakeValid(geom)")} FROM ST_Read(${gpkg}, layer='nta_2020')
      UNION ALL SELECT 'zip', z.geo_id, ST_Intersection(z.g, c.geom) FROM
        (SELECT geo_id, ${sp("ST_MakeValid(ST_Transform(geom, 'EPSG:4269', 'EPSG:4326', always_xy := true))")} g FROM ST_Read(${gpkg}, layer='zcta_2020')) z, city c
        WHERE ST_Intersects(z.g, c.geom)
      UNION ALL SELECT 'borough', geo_id, geom FROM boro`);
    // Parks overlap (a playground inside its park), so they are unioned, then split back into
    // disjoint pieces so each place is cut only against the pieces that touch it.
    await d.run(`CREATE TEMP TABLE park AS SELECT x.piece.geom geom FROM (
        SELECT unnest(ST_Dump(ST_Intersection(ST_Union_Agg(${sp("ST_MakeValid(geom)")}), (SELECT geom FROM city)))) piece FROM ST_Read(${q(parks.file)})
      ) x`);
    const rows = await d.all<{ k: string; geo_id: string; land: number; park: number }>(`
      SELECT p.k, p.geo_id, any_value(ST_Area(p.geom)) land, coalesce(sum(ST_Area(ST_Intersection(p.geom, park.geom))), 0) park
      FROM place p LEFT JOIN park ON ST_Intersects(p.geom, park.geom)
      WHERE p.geom IS NOT NULL GROUP BY 1, 2 ORDER BY 1, 2`);
    const out: Record<string, Record<string, [number, number, number]>> = {};
    for (const r of rows) (out[r.k] ??= {})[r.geo_id] = [km2(Number(r.land)), km2(Number(r.park)), share(Number(r.park), Number(r.land))];
    const file = {
      v: 1,
      /** Level -> place id -> [land km², park km², park share of land]. Water is left out of both. */
      areas: out,
      fields: ["land_km2", "park_km2", "park_share"],
      sources: { boundaries: "NYC DCP (shoreline-clipped tracts and boroughs, 2020 NTAs, ZCTAs clipped to the shoreline)", parks: `NYC Parks Properties (${PARKS_PROPERTIES})` },
    };
    const store = openStore();
    const rel = await putHashed(store, "area", "area", "json", JSON.stringify(file));
    const v = await publishDataset(store, {
      dataset: "area",
      refreshed_at: new Date().toISOString(),
      source_updated_at: { parks: parks.stamp },
      watermark: null,
      inputs: { parks: parks.file.replace(paths.raw(), "raw"), tract2020: b.tract2020.replace(paths.raw(), "raw"), borough: b.borough.replace(paths.raw(), "raw") },
      years: {},
      breaks: {},
      cubes: {},
      files: { area: rel },
      headline: Object.fromEntries(Object.entries(out).map(([k, v]) => [k, Object.keys(v).length])),
      changes: { kind: "publish", summary: "Land area and park land for every tract, NTA, ZIP and borough" },
    });
    log(`area: ${rows.length} places; ${v}`);
  } finally {
    d.close();
  }
}
