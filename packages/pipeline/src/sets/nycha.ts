// NYCHA developments as a named set: their shapes (a tile layer), their facts from the Development
// Data Book (apartments, population, NYCHA's own average rent), and each tract's relation to them
// (how much of the tract is NYCHA land, and how far the tract is from the nearest development).
// Follow-up questions ("rent around NYCHA") are answered from these relations in the browser.
import { mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { config, paths } from "../config";
import { Duck, q } from "../duck";
import { latestBoundaries } from "../geo/fetch";
import { log } from "../log";
import { openStore, publishDataset, putHashed, PUB } from "../publish/publish";

async function pull(id: string, kind: "geojson" | "json") {
  const meta = (await (
    await fetch(`${config.socrata.domain}/api/views/${id}.json`)
  ).json()) as { rowsUpdatedAt: number };
  const stamp = new Date(meta.rowsUpdatedAt * 1000).toISOString().slice(0, 10);
  const dir = paths.raw("socrata", id);
  await mkdir(dir, { recursive: true });
  const file = `${dir}/${stamp}.${kind}`;
  if (!(await Bun.file(file).exists())) {
    const res = await fetch(
      `${config.socrata.domain}/resource/${id}.${kind}?$limit=50000`,
    );
    if (!res.ok) throw new Error(`${id}: HTTP ${res.status}`);
    const body = new Uint8Array(await res.arrayBuffer());
    await Bun.write(file, body);
    await Bun.write(
      `${file}.sha256`,
      createHash("sha256").update(body).digest("hex") + "\n",
    );
  }
  return { file, stamp };
}

async function sh(cmd: string[]) {
  const p = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe" });
  const [err, code] = await Promise.all([
    new Response(p.stderr).text(),
    p.exited,
  ]);
  if (code !== 0) throw new Error(`${cmd[0]} failed: ${err.slice(-1500)}`);
}

export async function buildNycha() {
  const shapes = await pull("phvi-damg", "geojson");
  const book = await pull("evjd-dqpz", "json");
  const b = await latestBoundaries();
  const d = await Duck.open();
  await d.spatial();
  const store = openStore();

  await d.run(`CREATE TEMP TABLE dev AS
    SELECT tds_num AS id, developmen AS name, CASE upper(borough) WHEN 'MANHATTAN' THEN 'Manhattan' WHEN 'BRONX' THEN 'Bronx' WHEN 'BROOKLYN' THEN 'Brooklyn' WHEN 'QUEENS' THEN 'Queens' ELSE 'Staten Island' END AS borough, program, ST_MakeValid(geom) AS geom
    FROM ST_Read(${q(shapes.file)}) WHERE geom IS NOT NULL`);
  await d.run(`CREATE TEMP TABLE book AS
    SELECT tds_ AS id, sum(TRY_CAST(total_number_of_apartments AS INT))::INT apts, sum(TRY_CAST(total_population AS INT))::INT pop,
      -- the apartment-weighted average of NYCHA's own average gross rent
      (round(sum(TRY_CAST(replace(replace(avg_monthly_gross_rent, '$', ''), ',', '') AS DOUBLE) * TRY_CAST(total_number_of_apartments AS INT))
        / nullif(sum(TRY_CAST(total_number_of_apartments AS INT)) FILTER (WHERE avg_monthly_gross_rent IS NOT NULL), 0)))::INT rent,
      min(year(TRY_CAST(completion_date AS TIMESTAMP)))::INT built, max(data_as_of) as_of
    FROM read_json(${q(book.file)}, format='array') GROUP BY 1`);
  await d.run(
    `CREATE TEMP TABLE tract AS SELECT geoid id, ST_MakeValid(geom) geom FROM ST_Read(${q(b.tract2020)})`,
  );

  // Tiles: one layer "geo" with the development id and name, like every other layer.
  const work = paths.work("tiles");
  await mkdir(work, { recursive: true });
  const seq = `${work}/nycha.geojsons`;
  await d.run(
    `COPY (SELECT id AS geo_id, name, geom FROM dev) TO ${q(seq)} WITH (FORMAT GDAL, DRIVER 'GeoJSONSeq')`,
  );
  await sh([
    "tippecanoe",
    "-q",
    "-f",
    "-o",
    `${work}/nycha.pmtiles`,
    "-l",
    "geo",
    "-n",
    "nycha",
    "-Z9",
    "-z15",
    "--no-tiny-polygon-reduction",
    "-y",
    "geo_id",
    "-y",
    "name",
    seq,
  ]);
  const tilesRel = await putHashed(
    store,
    "tiles",
    "nycha",
    "pmtiles",
    new Uint8Array(await Bun.file(`${work}/nycha.pmtiles`).arrayBuffer()),
  );

  // Each tract's share of land that is NYCHA, and its distance (m, projected to State Plane) to the nearest development.
  const rel = await d.all<{
    id: string;
    share: number;
    dist: number;
    near: string;
  }>(`
    WITH t AS (SELECT id, geom, ST_Area(ST_Transform(geom, 'EPSG:4326', 'EPSG:2263', always_xy := true)) a, ST_Transform(geom, 'EPSG:4326', 'EPSG:2263', always_xy := true) g FROM tract),
         v AS (SELECT id, ST_Transform(geom, 'EPSG:4326', 'EPSG:2263', always_xy := true) g FROM dev),
         share AS (SELECT t.id, sum(ST_Area(ST_Intersection(t.g, v.g))) / any_value(t.a) s FROM t JOIN v ON ST_Intersects(t.g, v.g) GROUP BY t.id),
         near AS (SELECT t.id, arg_min(v.id, ST_Distance(t.g, v.g)) near, min(ST_Distance(t.g, v.g)) * 0.3048 dist
                  FROM t, v WHERE ST_DWithin(t.g, v.g, 5280) GROUP BY t.id)
    SELECT t.id, coalesce(share.s, 0) share, coalesce(near.dist, 99999) dist, near.near FROM t LEFT JOIN share USING (id) LEFT JOIN near USING (id)`);
  const devs = await d.all<{
    id: string;
    name: string;
    borough: string;
    program: string;
    apts: number | null;
    pop: number | null;
    rent: number | null;
    built: number | null;
    x: number;
    y: number;
    a: number;
    b2: number;
    c: number;
    e: number;
  }>(`
    SELECT dev.id, any_value(name) name, any_value(borough) borough, any_value(program) program, any_value(apts) apts, any_value(pop) pop, any_value(rent) rent, any_value(built) built,
      ST_X(ST_PointOnSurface(ST_Union_Agg(geom))) x, ST_Y(ST_PointOnSurface(ST_Union_Agg(geom))) y,
      ST_XMin(ST_Extent_Agg(geom)) a, ST_YMin(ST_Extent_Agg(geom)) b2, ST_XMax(ST_Extent_Agg(geom)) c, ST_YMax(ST_Extent_Agg(geom)) e
    FROM dev LEFT JOIN book USING (id) GROUP BY dev.id ORDER BY name`);
  const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
  const totals = await d.one<{ n: number; apts: number; pop: number }>(
    `SELECT count(*)::INT n, sum(apts)::INT apts, sum(pop)::INT pop FROM book`,
  );
  const set = {
    name: "NYCHA developments",
    /** The whole Data Book, mapped or not, so the dossier can say how much has a shape. */
    book: totals,
    as_of:
      (await d.one<{ a: string }>(`SELECT max(as_of) a FROM book`))?.a ?? null,
    items: Object.fromEntries(
      devs.map((x) => [
        x.id,
        [
          x.name,
          x.borough,
          x.apts,
          x.pop,
          x.rent,
          x.built,
          r4(x.x),
          r4(x.y),
          [r4(x.a), r4(x.b2), r4(x.c), r4(x.e)],
        ],
      ]),
    ),
    // tract -> [share of land that is NYCHA (0..1, 3 decimals), metres to nearest development, nearest id]
    tracts: Object.fromEntries(
      rel
        .filter((t) => t.dist < 99999)
        .map((t) => [
          t.id,
          [Math.round(t.share * 1000) / 1000, Math.round(t.dist), t.near],
        ]),
    ),
  };
  const setRel = await putHashed(
    store,
    "sets",
    "nycha",
    "json",
    JSON.stringify(set),
  );
  const root = JSON.parse(
    new TextDecoder().decode((await store.get(PUB + "manifest.json"))!),
  );
  const v = await publishDataset(store, {
    dataset: "nycha",
    refreshed_at: new Date().toISOString(),
    source_updated_at: { "phvi-damg": shapes.stamp, "evjd-dqpz": book.stamp },
    watermark: null,
    inputs: {
      shapes: shapes.file.replace(paths.raw(), "raw"),
      book: book.file.replace(paths.raw(), "raw"),
    },
    years: {},
    breaks: {},
    cubes: {},
    tiles: {
      nycha: {
        url: tilesRel.replace(/\.pmtiles$/, "") + "/{z}/{x}/{y}.mvt",
        minzoom: 9,
        maxzoom: 15,
      },
    },
    files: { set: setRel },
    headline: {
      developments: devs.length,
      apartments: devs.reduce((a, x) => a + (x.apts ?? 0), 0),
      population: devs.reduce((a, x) => a + (x.pop ?? 0), 0),
    },
    changes: {
      kind: "publish",
      summary: root.datasets.nycha
        ? "NYCHA developments refreshed"
        : `${devs.length} NYCHA developments published`,
    },
  });
  log(
    `nycha: ${devs.length} developments, ${Object.keys(set.tracts).length} tracts within a mile; ${v}`,
  );
  d.close();
}
