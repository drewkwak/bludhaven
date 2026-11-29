// W2.C: shapes for every geography, served tile by tile (C3). One PMTiles file per geography and
// vintage, one vector layer named "geo", features carrying only geo_id and name.
// Also writes each layer's ID list (the order cubes use) and the label and place index files.
import { mkdir } from "node:fs/promises";
import { config, paths } from "../config";
import { Duck, q } from "../duck";
import { latestBoundaries } from "../geo/fetch";
import { log } from "../log";
import { openStore, publishDataset, putHashed } from "../publish/publish";

const GPKG = () => q(`${config.rentMapDir}/boundaries.gpkg`);

interface Layer {
  key: string;
  sql: string;
  minzoom: number;
  maxzoom: number;
  flags: string[];
}

async function sh(cmd: string[]) {
  const p = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([
    new Response(p.stdout).text(),
    new Response(p.stderr).text(),
    p.exited,
  ]);
  if (code !== 0)
    throw new Error(`${cmd[0]} failed (${code}): ${err.slice(-2000)}`);
  return out + err;
}

export async function buildGeo() {
  const b = await latestBoundaries();
  const d = await Duck.open();
  await d.spatial();
  const work = paths.work("tiles");
  await mkdir(work, { recursive: true });

  await d.run(`CREATE TEMP TABLE boro AS SELECT
      CASE borocode WHEN '1' THEN '36061' WHEN '2' THEN '36005' WHEN '3' THEN '36047' WHEN '4' THEN '36081' ELSE '36085' END AS geo_id,
      boroname AS name, ST_MakeValid(geom) AS geom
    FROM ST_Read(${q(b.borough)})`);
  await d.run(
    `CREATE TEMP TABLE city AS SELECT ST_Union_Agg(geom) AS geom FROM boro`,
  );

  const layers: Layer[] = [
    {
      key: "tract-2020",
      sql: `SELECT geoid AS geo_id, 'Census tract ' || ctlabel AS name, ST_MakeValid(geom) AS geom FROM ST_Read(${q(b.tract2020)})`,
      minzoom: 8,
      maxzoom: 14,
      flags: ["--detect-shared-borders", "--no-tiny-polygon-reduction"],
    },
    {
      key: "nta-2020",
      sql: `SELECT geo_id, ntaname AS name, ST_MakeValid(geom) AS geom FROM ST_Read(${GPKG()}, layer='nta_2020')`,
      minzoom: 8,
      maxzoom: 13,
      flags: ["--detect-shared-borders", "--no-tiny-polygon-reduction"],
    },
    {
      // ZCTAs are TIGER shapes that run into the water: clip them to the city's shoreline.
      key: "zip-2020",
      sql: `SELECT z.geo_id, 'ZIP ' || z.geo_id AS name, ST_Intersection(ST_MakeValid(ST_Transform(z.geom, 'EPSG:4269', 'EPSG:4326', always_xy := true)), c.geom) AS geom
            FROM ST_Read(${GPKG()}, layer='zcta_2020') z, city c WHERE ST_Intersects(ST_Transform(z.geom, 'EPSG:4269', 'EPSG:4326', always_xy := true), c.geom)`,
      minzoom: 8,
      maxzoom: 13,
      flags: ["--detect-shared-borders", "--no-tiny-polygon-reduction"],
    },
    {
      key: "borough",
      sql: `SELECT geo_id, name, geom FROM boro`,
      minzoom: 6,
      maxzoom: 13,
      flags: ["--no-tiny-polygon-reduction"],
    },
  ];

  const store = openStore();
  const tiles: Record<
    string,
    { url: string; minzoom: number; maxzoom: number; bounds?: number[] }
  > = {};
  const ids: Record<string, string> = {};
  for (const l of layers) {
    await d.run(
      `CREATE OR REPLACE TEMP TABLE layer AS SELECT geo_id, name, geom FROM (${l.sql}) WHERE geom IS NOT NULL AND NOT ST_IsEmpty(geom) ORDER BY geo_id`,
    );
    if (l.key === "zip-2020")
      await d.run(
        `CREATE OR REPLACE TEMP TABLE zips AS SELECT geo_id, ST_MakeValid(geom) geom FROM layer`,
      );
    const seq = `${work}/${l.key}.geojsons`;
    await d.run(
      `COPY (SELECT geo_id, name, geom FROM layer) TO ${q(seq)} WITH (FORMAT GDAL, DRIVER 'GeoJSONSeq')`,
    );
    const out = `${work}/${l.key}.pmtiles`;
    await sh([
      "tippecanoe",
      "-q",
      "-f",
      "-o",
      out,
      "-l",
      "geo",
      "-n",
      l.key,
      `-Z${l.minzoom}`,
      `-z${l.maxzoom}`,
      ...l.flags,
      "-y",
      "geo_id",
      "-y",
      "name",
      seq,
    ]);
    const body = new Uint8Array(await Bun.file(out).arrayBuffer());
    const rel = await putHashed(store, "tiles", l.key, "pmtiles", body);
    const bounds = await d.one<{ a: number; b: number; c: number; e: number }>(
      `SELECT ST_XMin(g) a, ST_YMin(g) b, ST_XMax(g) c, ST_YMax(g) e FROM (SELECT ST_Extent_Agg(geom) g FROM layer)`,
    );
    tiles[l.key] = {
      url: rel.replace(/\.pmtiles$/, "") + "/{z}/{x}/{y}.mvt",
      minzoom: l.minzoom,
      maxzoom: l.maxzoom,
      ...(bounds
        ? {
            bounds: [bounds.a, bounds.b, bounds.c, bounds.e].map(
              (v) => Math.round(v * 1e4) / 1e4,
            ),
          }
        : {}),
    };
    const list = (
      await d.all<{ geo_id: string }>(
        `SELECT geo_id FROM layer ORDER BY geo_id`,
      )
    ).map((r) => r.geo_id);
    ids[l.key] = await putHashed(
      store,
      "geo",
      `${l.key}.ids`,
      "json",
      JSON.stringify(list),
    );
    log(
      `${l.key}: ${list.length} features, ${(body.byteLength / 1e6).toFixed(2)} MB pmtiles`,
    );
  }

  // Basemap: a Protomaps extract of the city (OpenStreetMap data, ODbL), if one has been fetched.
  // `pmtiles extract https://build.protomaps.com/<date>.pmtiles .data/raw/protomaps/nyc-<date>.pmtiles --bbox=-74.27,40.48,-73.68,40.93 --maxzoom=15`
  const { readdir } = await import("node:fs/promises");
  const pm = (await readdir(paths.raw("protomaps")).catch(() => [] as string[]))
    .filter((f) => f.endsWith(".pmtiles"))
    .sort()
    .pop();
  if (pm) {
    const body = new Uint8Array(
      await Bun.file(paths.raw("protomaps", pm)).arrayBuffer(),
    );
    const rel = await putHashed(store, "tiles", "basemap", "pmtiles", body);
    tiles.basemap = {
      url: rel.replace(/\.pmtiles$/, "") + "/{z}/{x}/{y}.mvt",
      minzoom: 0,
      maxzoom: 15,
    };
    log(`basemap: ${pm}, ${(body.byteLength / 1e6).toFixed(0)} MB`);
  } else log("basemap: none fetched; roads will not draw");

  // Place index: every place a person can name, with its parents. Feeds search and the dossier header.
  const places = await d.all<{
    k: string;
    id: string;
    n: string;
    nta: string | null;
    b: string;
    x: number;
    y: number;
  }>(`
    WITH t AS (SELECT geoid id, 'Census tract ' || ctlabel n, nta2020 nta, ntaname, boroname b, ST_PointOnSurface(ST_MakeValid(geom)) p FROM ST_Read(${q(b.tract2020)})),
         n AS (SELECT geo_id id, ntaname n, boroname b, ntatype, ST_PointOnSurface(ST_MakeValid(geom)) p FROM ST_Read(${GPKG()}, layer='nta_2020'))
    SELECT 'tract' k, id, n, nta, b, ST_X(p) x, ST_Y(p) y FROM t
    UNION ALL SELECT 'nta', id, n, NULL, b, ST_X(p), ST_Y(p) FROM n
    UNION ALL SELECT 'borough', geo_id, name, NULL, name, ST_X(ST_PointOnSurface(geom)), ST_Y(ST_PointOnSurface(geom)) FROM boro
    UNION ALL SELECT 'zip', geo_id, 'ZIP ' || geo_id, NULL, '', ST_X(ST_PointOnSurface(geom)), ST_Y(ST_PointOnSurface(geom)) FROM zips`);
  const ntaName = new Map(
    places.filter((p) => p.k === "nta").map((p) => [p.id, p.n]),
  );
  const r5 = (v: number) => Math.round(v * 1e5) / 1e5;
  const index = {
    tract: Object.fromEntries(
      places
        .filter((p) => p.k === "tract")
        .map((p) => [p.id, [p.n, p.nta ?? "", p.b, r5(p.x), r5(p.y)]]),
    ),
    nta: Object.fromEntries(
      places
        .filter((p) => p.k === "nta")
        .map((p) => [p.id, [p.n, p.b, r5(p.x), r5(p.y)]]),
    ),
    borough: Object.fromEntries(
      places
        .filter((p) => p.k === "borough")
        .map((p) => [p.id, [p.n, r5(p.x), r5(p.y)]]),
    ),
    zip: Object.fromEntries(
      places
        .filter((p) => p.k === "zip")
        .map((p) => [p.id, [r5(p.x), r5(p.y)]]),
    ),
  };
  // Bounding boxes, so a focused place can be framed exactly.
  const boxes = await d.all<{
    k: string;
    a: number;
    b: number;
    c: number;
    e: number;
  }>(`
    SELECT 'nta:' || geo_id k, ST_XMin(g) a, ST_YMin(g) b, ST_XMax(g) c, ST_YMax(g) e
      FROM (SELECT geo_id, ST_Extent(geom) g FROM ST_Read(${GPKG()}, layer='nta_2020'))
    UNION ALL SELECT 'borough:' || geo_id, ST_XMin(g), ST_YMin(g), ST_XMax(g), ST_YMax(g) FROM (SELECT geo_id, ST_Extent(geom) g FROM boro)
    UNION ALL SELECT 'zip:' || geo_id, ST_XMin(g), ST_YMin(g), ST_XMax(g), ST_YMax(g) FROM (SELECT geo_id, ST_Extent(geom) g FROM zips)`);
  const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
  const withBoxes = {
    ...index,
    bbox: Object.fromEntries(
      boxes.map((x) => [x.k, [r4(x.a), r4(x.b), r4(x.c), r4(x.e)]]),
    ),
  };
  const placesRel = await putHashed(
    store,
    "geo",
    "places",
    "json",
    JSON.stringify(withBoxes),
  );

  // Map labels: boroughs (tracked capitals to z12.4) and residential neighborhoods (from z11.4).
  const labels = await d.all<{ k: string; n: string; x: number; y: number }>(`
    SELECT 'nta' k, ntaname n, ST_X(ST_PointOnSurface(geom)) x, ST_Y(ST_PointOnSurface(geom)) y
      FROM ST_Read(${GPKG()}, layer='nta_2020') WHERE ntatype = '0'
    UNION ALL SELECT 'borough', name, ST_X(ST_PointOnSurface(geom)), ST_Y(ST_PointOnSurface(geom)) FROM boro`);
  const labelsRel = await putHashed(
    store,
    "geo",
    "labels",
    "json",
    JSON.stringify(
      labels.map((l) => [
        l.k === "borough" ? 1 : 0,
        l.n.replace(/\s*\(.*\)$/, ""),
        r5(l.x),
        r5(l.y),
      ]),
    ),
  );
  log(
    `places: ${places.length}; labels: ${labels.length}; ${ntaName.size} NTAs`,
  );

  const version = await publishDataset(store, {
    dataset: "geo",
    refreshed_at: new Date().toISOString(),
    source_updated_at: Object.fromEntries(
      Object.entries(b).map(([k, f]) => [k, f.split("/").pop()!.slice(0, 10)]),
    ),
    watermark: null,
    inputs: {
      ...Object.fromEntries(
        Object.entries(b).map(([k, f]) => [
          k,
          f.replace(config.dataDir + "/", ""),
        ]),
      ),
      gpkg: "rent-map/boundaries.gpkg",
    },
    years: {},
    breaks: {},
    cubes: {},
    tiles,
    ids,
    files: { places: placesRel, labels: labelsRel },
    changes: {
      kind: "publish",
      summary: `${Object.keys(tiles).length} boundary layers built`,
    },
  });
  log(`geo published: ${version}`);
  d.close();
}
