// Area files for the citywide point sets a building page reads (restrooms, schools, subway track):
// each set's rows split over a grid (@bludhaven/schema/areas) so the server reads one small file per
// address instead of the whole set. The whole-set files stay published and named in the manifest,
// so code that reads them keeps working.
//
// `sets:areas` adds the area files to the current version of each set without rebuilding it from
// its sources; the set builders add them on every build.
import { AREA_REACH, schoolDistrict } from "@bludhaven/schema/areas";
import { log } from "../log";
import {
  hash8,
  manifestAt,
  manifestRel,
  openStore,
  publishDataset,
  PUB,
  putAreas,
  putHashed,
  readControl,
} from "../publish/publish";
import type { Store } from "../publish/store";

type Files = Record<string, string>;
type Point = readonly [number, number];

export async function restroomAreas(store: Store, rows: readonly (readonly unknown[])[]): Promise<Files> {
  return {
    areas: await putAreas(store, "sets/restrooms", rows, (r) => [r[0] as number, r[1] as number], AREA_REACH.restrooms),
  };
}

/** Rows are [DBN, school row]; the school row's [3] and [4] are lon and lat. */
export async function schoolAreas(store: Store, schools: Record<string, readonly unknown[]>): Promise<Files> {
  const at = ([, r]: readonly [string, readonly unknown[]]): Point | null =>
    typeof r[3] === "number" && typeof r[4] === "number" ? [r[3], r[4]] : null;
  // The set by district too, for a zoned school outside the address's area file.
  const byDistrict = new Map<string, Record<string, readonly unknown[]>>();
  for (const [dbn, r] of Object.entries(schools)) {
    const d = schoolDistrict(dbn);
    if (!byDistrict.has(d)) byDistrict.set(d, {});
    byDistrict.get(d)![dbn] = r;
  }
  const bodies = [...byDistrict].map(([d, s]) => [d, JSON.stringify({ v: 1, schools: s })] as const).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const districts = `sets/schools/districts.${hash8(bodies.map((b) => b.join("\n")).join("\n"))}/`;
  for (const [d, body] of bodies)
    if (!(await store.exists(`${PUB}${districts}${d}.json`))) await store.put(`${PUB}${districts}${d}.json`, body, "application/json");
  return { areas: await putAreas(store, "sets/schools", Object.entries(schools), at, AREA_REACH.schools), districts };
}

/** The index without its track cells (`core`), and the cells as area files (`track`). */
export async function subwayAreas(
  store: Store,
  index: { track: { cell_m: number; cells: readonly (readonly unknown[])[] } },
): Promise<Files> {
  const core = JSON.stringify({ ...index, track: { cell_m: index.track.cell_m, cells: [] } });
  return {
    core: await putHashed(store, "subwayfacts", "core", "json", core),
    track: await putAreas(
      store,
      "subwayfacts",
      index.track.cells,
      (c) => [c[0] as number, c[1] as number],
      AREA_REACH.track,
    ),
  };
}

const SPLITS: Record<string, { file: string; add: (store: Store, set: never) => Promise<Files> }> = {
  restrooms: { file: "set", add: (s, set: { rows: unknown[][] }) => restroomAreas(s, set.rows) },
  schools: { file: "set", add: (s, set: { schools: Record<string, unknown[]> }) => schoolAreas(s, set.schools) },
  subwayfacts: { file: "index", add: (s, set: Parameters<typeof subwayAreas>[1]) => subwayAreas(s, set) },
};

/** Add area files to the current version of each split set; a set that already has them is left alone. */
export async function buildAreas() {
  const store = openStore();
  for (const [dataset, split] of Object.entries(SPLITS)) {
    const c = await readControl(store, dataset);
    const m = c?.current ? await manifestAt(store, manifestRel(dataset, c.current)) : undefined;
    const path = m?.files?.[split.file];
    if (!m || !path) {
      log(`areas: ${dataset} not built, skipped`);
      continue;
    }
    const raw = await store.get(PUB + path);
    if (!raw) throw new Error(`areas: ${dataset} names ${path}, which is not in the store`);
    const files = await split.add(store, JSON.parse(new TextDecoder().decode(raw)) as never);
    if (Object.entries(files).every(([k, v]) => m.files?.[k] === v)) {
      log(`areas: ${dataset} already has them`);
      continue;
    }
    const { schema_version: _s, version: _v, ...rest } = m;
    const v = await publishDataset(store, {
      ...rest,
      files: { ...m.files, ...files },
      changes: { kind: "correction", summary: "Files: split into area files; same data" },
    });
    log(`areas: ${dataset} ${Object.values(files).join(", ")}; ${v}`);
  }
}
