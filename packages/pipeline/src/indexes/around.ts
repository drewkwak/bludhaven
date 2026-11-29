// The Around index (interaction model v4, "Around, as a verb"): for every tract, neighborhood (NTA)
// and ZIP, the latest full year's count of every event dataset there, with the year before, so a
// right-click on the map can list "HPD violations here: 1,240" without loading thirty cubes. Derived
// only from published cubes; one small file per area, published as the "around" dataset.
// NTAs are whole tracts, so their counts are exact sums. ZIPs don't follow tract lines: a dataset
// published by ZIP is exact, and a tract dataset is summed over the tracts whose center falls in the
// ZIP, marked approximate (the fourth element) so the menu can say so.
// Next to each area's counts sits its rank file (ADR 0015, "Profile"): where each count, and each
// rate per 1,000 homes, falls among every area of the same kind, so "tell me everything about this
// tract" can lead with what is unusual here without loading any distribution in the browser.
import { existsSync } from "node:fs";
import {
  acsValue,
  decodeCube,
  decodeDataset,
  decodeRoot,
  LAYER_RE,
  NO_VALUE,
  type AcsSet,
  type DatasetManifest,
} from "@bludhaven/schema";
import { config, paths } from "../config";
import { Duck, q } from "../duck";
import { log } from "../log";
import { openStore, publishDataset, PUB } from "../publish/publish";

/** Per area: dataset -> [year, count, count the year before, 1 when approximate]. */
type Cell =
  [number, number, number | null] | [number, number, number | null, 1];
type Row = Record<string, Cell>;
type Level = "tract" | "nta" | "zip";

/** Fewer homes than this and an area gets no rate: a park or an airport is not a place to compare. */
export const MIN_HOMES = 50;

/**
 * Per dataset: [percentile of the count, percentile of the rate per 1,000 homes or null, the
 * typical (median) count, the typical rate or null, -1 | 0 | 1 when the count is clearly below,
 * not clearly apart from, or clearly above what the typical rate (else the typical count) expects].
 */
export type RankCell = [
  pc: number,
  pr: number | null,
  mc: number,
  mr: number | null,
  clear: -1 | 0 | 1,
];
export interface RankFile {
  level: Level;
  areas: number;
  homes: number | null;
  ds: Record<string, RankCell>;
}

/** Mid-rank percentile, 0..100: ties share the middle of their run, so a zero among many zeros is not "lowest". */
export function percentile(sorted: readonly number[], v: number): number {
  let lo = 0,
    hi = sorted.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (sorted[m]! < v) lo = m + 1;
    else hi = m;
  }
  let eq = lo;
  while (eq < sorted.length && sorted[eq] === v) eq++;
  return sorted.length
    ? Math.round(((lo + (eq - lo) / 2) / sorted.length) * 1000) / 10
    : 50;
}
export const median = (sorted: readonly number[]) => {
  const n = sorted.length;
  return n
    ? n % 2
      ? sorted[(n - 1) / 2]!
      : (sorted[n / 2 - 1]! + sorted[n / 2]!) / 2
    : 0;
};

/** A count against what was expected of it: clear when the gap passes 1.645·√expected (Poisson, 90%). */
export const clearOf = (n: number, expected: number): -1 | 0 | 1 => {
  const gap = n - expected;
  return Math.abs(gap) > 1.645 * Math.sqrt(Math.max(expected, 1))
    ? gap > 0
      ? 1
      : -1
    : 0;
};

/**
 * Rank files for one level. `counts` is dataset -> area -> count (areas left out had none),
 * `areas` every area of the level, `homes` area -> housing units where known.
 */
export function rankLevel(
  level: Level,
  areas: readonly string[],
  counts: Map<string, Map<string, number>>,
  homes: Map<string, number>,
): Map<string, RankFile> {
  const out = new Map<string, RankFile>(
    areas.map((a) => [
      a,
      { level, areas: areas.length, homes: homes.get(a) ?? null, ds: {} },
    ]),
  );
  const rated = areas.filter((a) => (homes.get(a) ?? 0) >= MIN_HOMES);
  for (const [ds, by] of counts) {
    const all = areas.map((a) => by.get(a) ?? 0).sort((x, y) => x - y);
    const rates = rated
      .map((a) => ((by.get(a) ?? 0) * 1000) / homes.get(a)!)
      .sort((x, y) => x - y);
    const mc = median(all),
      mr = rates.length ? median(rates) : null;
    for (const a of areas) {
      const n = by.get(a) ?? 0;
      // A zero is news only where the typical area has some.
      if (n === 0 && mc === 0) continue;
      const h = homes.get(a) ?? 0;
      const rate = h >= MIN_HOMES && mr !== null ? (n * 1000) / h : null;
      const expected = rate !== null ? (mr! * h) / 1000 : mc;
      out.get(a)!.ds[ds] = [
        percentile(all, n),
        rate !== null ? percentile(rates, rate) : null,
        mc,
        mr === null ? null : Math.round(mr * 100) / 100,
        clearOf(n, expected),
      ];
    }
  }
  return out;
}

/** Tract -> ZIP by the tract's point on surface, from the ZCTA shapes in the boundaries file. */
async function tractZips(
  points: Record<string, [string, string, string, number, number]>,
): Promise<Map<string, string>> {
  // The ZCTA shapes: the rent map's boundaries file locally, else the ZIP tiles' source the
  // points cubes use (the daily refresh restores work/tiles).
  const gpkg = `${config.rentMapDir}/boundaries.gpkg`,
    tiles = paths.work("tiles", "zip-2020.geojsons");
  const src = existsSync(gpkg)
    ? {
        geom: "ST_Transform(geom, 'EPSG:4269', 'EPSG:4326', always_xy := true)",
        from: `ST_Read(${q(gpkg)}, layer='zcta_2020')`,
      }
    : existsSync(tiles)
      ? { geom: "geom", from: `ST_Read(${q(tiles)})` }
      : undefined;
  if (!src) {
    log("around: no ZIP shapes, so ZIPs get only ZIP datasets");
    return new Map();
  }
  const d = await Duck.open();
  try {
    await d.spatial();
    const vals = Object.entries(points)
      .map(([id, t]) => `(${q(id)}, ${t[3]}, ${t[4]})`)
      .join(",");
    await d.run(
      `CREATE TEMP TABLE pts AS SELECT * FROM (VALUES ${vals}) v(id, x, y)`,
    );
    await d.run(
      `CREATE TEMP TABLE z AS SELECT geo_id, ST_MakeValid(${src.geom}) geom FROM ${src.from}`,
    );
    const rows = await d.all<{ id: string; zip: string }>(
      `SELECT pts.id, z.geo_id zip FROM pts JOIN z ON ST_Contains(z.geom, ST_Point(pts.x, pts.y))`,
    );
    return new Map(rows.map((r) => [r.id, r.zip]));
  } finally {
    d.close();
  }
}

export async function buildAround() {
  const store = openStore();
  const json = async (p: string) =>
    JSON.parse(new TextDecoder().decode(await store.get(PUB + p)));
  const root = decodeRoot(await json("manifest.json"));
  const geo = decodeDataset(await json(root.datasets.geo!.manifest));
  const places = (await json(geo.files!.places!)) as {
    tract: Record<string, [string, string, string, number, number]>;
  };
  const zipOf = await tractZips(places.tract);
  // Homes per area, from the ACS set when it is built.
  const homes: Record<Level, Map<string, number>> = {
    tract: new Map(),
    nta: new Map(),
    zip: new Map(),
  };
  const acsFile = root.datasets.acs
    ? decodeDataset(await json(root.datasets.acs.manifest)).files?.set
    : undefined;
  if (acsFile) {
    const acs = (await json(acsFile)) as AcsSet;
    for (const level of ["tract", "nta", "zip"] as const)
      for (const [id, r] of Object.entries(acs[level])) {
        const e = acsValue(acs, r, "housing_units").e;
        if (e != null) homes[level].set(id, e);
      }
  } else log("around: no ACS set, so ranks are by count only");
  const zipIds = geo.ids?.["zip-2020"]
    ? ((await json(geo.ids["zip-2020"])) as string[])
    : [];
  const rows: Record<Level, Map<string, Row>> = {
    tract: new Map(),
    nta: new Map(),
    zip: new Map(),
  };
  const add = (
    level: Level,
    area: string,
    ds: string,
    year: number,
    n: number,
    p: number | null,
    approx: boolean,
  ) => {
    const row = rows[level].get(area) ?? rows[level].set(area, {}).get(area)!;
    const c = row[ds];
    if (!c) {
      row[ds] = approx ? [year, n, p, 1] : [year, n, p];
      return;
    }
    c[1] += n;
    c[2] = c[2] == null && p == null ? null : (c[2] ?? 0) + (p ?? 0);
  };
  const used: string[] = [];
  for (const [id, e] of Object.entries(root.datasets)) {
    if (!LAYER_RE.test(id) || id === "rent" || id === "geo" || id === "around")
      continue;
    let m: DatasetManifest;
    try {
      m = decodeDataset(await json(e.manifest));
    } catch {
      continue;
    }
    const level: "tract" | "zip" | undefined = m.cubes[`${id}.tract.2020`]
      ? "tract"
      : m.cubes[`${id}.zip.2020`]
        ? "zip"
        : undefined;
    if (!level) continue;
    const c = m.cubes[`${id}.${level}.2020`]!;
    const series = c.series.nominal ?? Object.values(c.series)[0];
    if (!series) continue;
    const ids = (await json(c.ids)) as string[];
    const bytes = await store.get(PUB + series);
    if (!bytes) continue;
    const cube = decodeCube(bytes);
    // The latest year that is not partial ("to date"), else the latest.
    const full = cube.years.filter(
      (y) => !(c.periods[y.year] ?? "").includes("to date"),
    );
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
      const p =
        prev && prev.value[i] !== NO_VALUE
          ? Math.round(prev.value[i]! * scale)
          : null;
      const area = ids[i]!;
      if (level === "zip") {
        add("zip", area, id, cur.year, n, p, false);
        continue;
      }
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
    for (const [area, row] of rows[level])
      await store.put(
        `${PUB}${dir}/${level}/${area}.json`,
        JSON.stringify(row),
        "application/json",
      );
  const tracts = Object.keys(places.tract);
  const universe: Record<Level, string[]> = {
    tract: tracts,
    nta: [...new Set(tracts.map((t) => places.tract[t]![1]).filter(Boolean))],
    zip: [...new Set([...zipIds, ...rows.zip.keys()])],
  };
  for (const level of ["tract", "nta", "zip"] as const) {
    const counts = new Map<string, Map<string, number>>();
    for (const [area, row] of rows[level])
      for (const [ds, c] of Object.entries(row))
        (counts.get(ds) ?? counts.set(ds, new Map()).get(ds)!).set(area, c[1]);
    for (const [area, f] of rankLevel(
      level,
      universe[level],
      counts,
      homes[level],
    ))
      if (Object.keys(f.ds).length)
        await store.put(
          `${PUB}${dir}/rank/${level}/${area}.json`,
          JSON.stringify(f),
          "application/json",
        );
  }
  log(
    `around: ${rows.tract.size} tracts, ${rows.nta.size} NTAs, ${rows.zip.size} ZIPs × ${used.length} datasets`,
  );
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
    headline: { datasets: used, levels: ["tract", "nta", "zip"], rank: true },
    changes: {
      kind: "publish",
      summary: `What is in each tract, neighborhood and ZIP, from ${used.length} datasets`,
    },
  } as never);
}
