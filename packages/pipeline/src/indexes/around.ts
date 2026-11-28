// The Around index (interaction model v4, "Around, as a verb"): for every tract, neighborhood (NTA)
// and ZIP, the latest full year's count of every event dataset there, with the year before, so a
// right-click on the map can list "HPD violations here: 1,240" without loading thirty cubes. Derived
// only from published cubes; one small file per area, published as the "around" dataset.
// NTAs are whole tracts, so their counts are exact sums. ZIPs don't follow tract lines: a dataset
// published by ZIP is exact, and a tract dataset is summed over the tracts whose center falls in the
// ZIP, marked approximate (the fourth element) so the menu can say so.
import { existsSync } from "node:fs";
import { decodeCube, decodeDataset, decodeRoot, NO_VALUE, type DatasetManifest } from "@bludhaven/schema";
import { config } from "../config";
import { Duck, q } from "../duck";
import { log } from "../log";
import { openStore, publishDataset, PUB } from "../publish/publish";

const LAYER_RE = /^[a-z0-9]{1,16}$/;

/** Per area: dataset -> [year, count, count the year before, 1 when approximate]. */
type Cell = [number, number, number | null] | [number, number, number | null, 1];
type Row = Record<string, Cell>;
type Level = "tract" | "nta" | "zip";

/** Tract -> ZIP by the tract's point on surface, from the ZCTA shapes in the boundaries file. */
async function tractZips(points: Record<string, [string, string, string, number, number]>): Promise<Map<string, string>> {
  const gpkg = `${config.rentMapDir}/boundaries.gpkg`;
  if (!existsSync(gpkg)) { log("around: no boundaries.gpkg, so ZIPs get only ZIP datasets"); return new Map(); }
  const d = await Duck.open();
  try {
    await d.spatial();
    const vals = Object.entries(points).map(([id, t]) => `(${q(id)}, ${t[3]}, ${t[4]})`).join(",");
    await d.run(`CREATE TEMP TABLE pts AS SELECT * FROM (VALUES ${vals}) v(id, x, y)`);
    await d.run(`CREATE TEMP TABLE z AS SELECT geo_id, ST_MakeValid(ST_Transform(geom, 'EPSG:4269', 'EPSG:4326', always_xy := true)) geom FROM ST_Read(${q(gpkg)}, layer='zcta_2020')`);
    const rows = await d.all<{ id: string; zip: string }>(`SELECT pts.id, z.geo_id zip FROM pts JOIN z ON ST_Contains(z.geom, ST_Point(pts.x, pts.y))`);
    return new Map(rows.map((r) => [r.id, r.zip]));
  } finally { d.close(); }
}

export async function buildAround() {
  const store = openStore();
  const json = async (p: string) => JSON.parse(new TextDecoder().decode(await store.get(PUB + p)));
  const root = decodeRoot(await json("manifest.json"));
  const geo = decodeDataset(await json(root.datasets.geo!.manifest));
  const places = (await json(geo.files!.places!)) as { tract: Record<string, [string, string, string, number, number]> };
  const zipOf = await tractZips(places.tract);
  const rows: Record<Level, Map<string, Row>> = { tract: new Map(), nta: new Map(), zip: new Map() };
  const add = (level: Level, area: string, ds: string, year: number, n: number, p: number | null, approx: boolean) => {
    const row = rows[level].get(area) ?? rows[level].set(area, {}).get(area)!;
    const c = row[ds];
    if (!c) { row[ds] = approx ? [year, n, p, 1] : [year, n, p]; return; }
    c[1] += n;
    c[2] = c[2] == null && p == null ? null : (c[2] ?? 0) + (p ?? 0);
  };
  const used: string[] = [];
  for (const [id, e] of Object.entries(root.datasets)) {
    if (!LAYER_RE.test(id) || id === "rent" || id === "geo" || id === "around") continue;
    let m: DatasetManifest;
    try { m = decodeDataset(await json(e.manifest)); } catch { continue; }
    const level: "tract" | "zip" | undefined = m.cubes[`${id}.tract.2020`] ? "tract" : m.cubes[`${id}.zip.2020`] ? "zip" : undefined;
    if (!level) continue;
    const c = m.cubes[`${id}.${level}.2020`]!;
    const series = c.series.nominal ?? Object.values(c.series)[0];
    if (!series) continue;
    const ids = (await json(c.ids)) as string[];
    const bytes = await store.get(PUB + series);
    if (!bytes) continue;
    const cube = decodeCube(bytes);
    // The latest year that is not partial ("to date"), else the latest.
    const full = cube.years.filter((y) => !(c.periods[y.year] ?? "").includes("to date"));
    const ys = full.length ? full : cube.years;
    const cur = ys[ys.length - 1];
    if (!cur) continue;
    const prev = cube.years.find((y) => y.year === cur.year - 1);
    const scale = c.scale ?? 1;
    used.push(id);
    for (let i = 0; i < ids.length; i++) {
      const v = cur.value[i]!;
      if (v === NO_VALUE || v === 0) continue;
      const n = Math.round(v * scale);
      const p = prev && prev.value[i] !== NO_VALUE ? Math.round(prev.value[i]! * scale) : null;
      const area = ids[i]!;
      if (level === "zip") { add("zip", area, id, cur.year, n, p, false); continue; }
      add("tract", area, id, cur.year, n, p, false);
      const nta = places.tract[area]?.[1];
      if (nta) add("nta", nta, id, cur.year, n, p, false);
      const zip = zipOf.get(area);
      if (zip) add("zip", zip, id, cur.year, n, p, true);
    }
  }
  const version = `v-${new Date().toISOString().slice(0, 10)}-${Date.now().toString(36)}`;
  const dir = `profiles/around/${version}`;
  for (const level of ["tract", "nta", "zip"] as const)
    for (const [area, row] of rows[level]) await store.put(`${PUB}${dir}/${level}/${area}.json`, JSON.stringify(row), "application/json");
  log(`around: ${rows.tract.size} tracts, ${rows.nta.size} NTAs, ${rows.zip.size} ZIPs × ${used.length} datasets`);
  await publishDataset(store, {
    dataset: "around",
    refreshed_at: new Date().toISOString(),
    source_updated_at: {},
    watermark: null,
    inputs: Object.fromEntries(used.map((d) => [d, root.datasets[d]!.version])),
    years: {},
    breaks: {},
    cubes: {},
    profiles: dir + "/",
    headline: { datasets: used, levels: ["tract", "nta", "zip"] },
    changes: { kind: "publish", summary: `What is in each tract, neighborhood and ZIP, from ${used.length} datasets` },
  } as never);
}
