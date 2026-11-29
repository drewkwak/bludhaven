// Builds the end-to-end fixture (e2e/fixture/pub.tar.gz) from a full local bucket and a recording
// of the files a test run asked for. Run it when the tests start reading new files:
//
//   1. Record against the full data (needs `bun pipeline all` first):
//        rm -f /tmp/e2e-paths.txt
//        E2E_DATA_DIR=.data E2E_RECORD=/tmp/e2e-paths.txt bunx playwright test -c apps/web --update-snapshots=none
//   2. Cut the fixture:
//        bun apps/web/e2e/fixture/build.ts --from .data/bucket/pub --paths /tmp/e2e-paths.txt
//
// What goes in:
//   - The root manifest and every current dataset manifest (431 of them), whole. Ask builds its
//     catalog from these, so the fixture catalog is as large as the real one (a 423-option list once
//     broke Ask while tests that used a small catalog stayed green).
//   - The geo, NYCHA and boundary tile files, whole (about 3 MB).
//   - Cubes, profiles and basemap tiles: only those the recording lists. The basemap is cut down to
//     the recorded tiles; every other tile answers 204 (empty), as the real tile Worker does.
//   - A small invented "buildings" dataset (block 3-01852, one tract and one ZIP of lot lists), so
//     /b/{BBL} renders without the building pipeline. Its counts are made up and say so.
//   - A tiny address index (work/addresses.sqlite) for the search box.
import { Database } from "bun:sqlite";
import { mkdir, mkdtemp, readFile, rm, writeFile, copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { decodeDataset, decodeRoot, type DatasetManifest } from "@bludhaven/schema";
import { BUILDINGS_FORMAT, monthIndex, ownerKey, ownerShard, type BlockFile, type OwnerFile, type PlaceLots } from "@bludhaven/schema/building";
import { readTile, TILE_PATH } from "../../../tiles/src/handler";
import { SCHEMA, ftsText } from "../../../../packages/pipeline/src/indexes/addresses";
import { PMTiles, type Source } from "pmtiles";
import { writePmtiles } from "./pmtiles";
import { inventFootprints } from "./footprints";
import { inventPlanned } from "./planned";
import { inventBusinesses } from "./businesses";

const { values: args } = parseArgs({ options: { from: { type: "string" }, paths: { type: "string" }, out: { type: "string" } } });
if (!args.from || !args.paths) throw new Error("usage: build.ts --from <bucket>/pub --paths <recorded paths> [--out <tar.gz>]");
const FROM = resolve(args.from);
const OUT = resolve(args.out ?? join(import.meta.dir, "pub.tar.gz"));
const stage = await mkdtemp(join(tmpdir(), "bh-fixture-"));
const PUB = join(stage, "bucket/pub");

const read = (p: string) => readFile(join(FROM, p));
const json = async (p: string) => JSON.parse((await read(p)).toString()) as unknown;
const files = new Set<string>();
async function copy(p: string) {
  if (files.has(p)) return;
  files.add(p);
  await mkdir(dirname(join(PUB, p)), { recursive: true });
  await copyFile(join(FROM, p), join(PUB, p));
}
async function put(p: string, body: unknown) {
  files.add(p);
  await mkdir(dirname(join(PUB, p)), { recursive: true });
  await writeFile(join(PUB, p), typeof body === "string" || body instanceof Uint8Array ? body : JSON.stringify(body));
}

// Manifests, whole.
const root = decodeRoot(await json("manifest.json"));
const manifests: Record<string, DatasetManifest> = {};
for (const [id, e] of Object.entries(root.datasets)) {
  manifests[id] = decodeDataset(await json(e.manifest));
  await copy(e.manifest);
}
for (const p of ["changelog.json", "releases.json"]) await copy(p);

// Geo, sets and the boundary tiles, whole. The basemap is cut below.
const geo = manifests.geo!;
for (const p of [...Object.values(geo.files ?? {}), ...Object.values(geo.ids ?? {})]) await copy(p);
for (const p of Object.values(manifests.nycha?.files ?? {})) await copy(p);
const tileNames = new Set<string>();
for (const m of Object.values(manifests)) for (const t of Object.values(m.tiles ?? {})) tileNames.add(/tiles\/([^/]+)\//.exec(t.url)![1]!);

// Recorded files.
const recorded = [...new Set((await readFile(args.paths, "utf8")).split("\n").filter(Boolean))].sort();
const basemapTiles = new Map<string, { z: number; x: number; y: number }[]>();
for (const p of recorded) {
  const t = TILE_PATH.exec(p);
  if (t) {
    const [, name, z, x, y] = t;
    if (!name!.startsWith("basemap.")) continue;
    const list = basemapTiles.get(name!) ?? [];
    list.push({ z: Number(z), x: Number(x), y: Number(y) });
    basemapTiles.set(name!, list);
    continue;
  }
  if (p.startsWith("buildings/") || p.startsWith("footprints/") || p === "manifest.json" || p.startsWith("manifests/buildings/") || p.startsWith("manifests/footprints/") || p.startsWith("businesses/") || p.startsWith("manifests/businesses/")) continue;
  if (await Bun.file(join(FROM, p)).exists()) await copy(p);
}
for (const name of tileNames) {
  const key = `tiles/${name}.pmtiles`;
  if (!name.startsWith("basemap.")) { await copy(key); continue; }
  const file = Bun.file(join(FROM, key));
  const range = async (_k: string, offset: number, length: number) => file.slice(offset, offset + length).arrayBuffer();
  const source: Source = { getKey: () => key, getBytes: async (offset, length) => ({ data: await file.slice(offset, offset + length).arrayBuffer() }) };
  const pm = new PMTiles(source);
  const tiles = [];
  for (const t of basemapTiles.get(name) ?? []) {
    const r = await readTile(range, "", `tiles/${name}/${t.z}/${t.x}/${t.y}.mvt`);
    if (r?.data) tiles.push({ ...t, data: new Uint8Array(r.data) });
  }
  await put(key, writePmtiles(await pm.getHeader(), await pm.getMetadata(), tiles));
  console.log(`basemap: ${tiles.length} tiles`);
}

// An invented buildings dataset around 475 Tompkins Avenue (BBL 3-01852-0001, tract 269, ZIP 11216).
const BASE = "buildings/fixture/";
const m = (y: number, mo: number) => monthIndex(y, mo);
const lots: BlockFile["lots"] = {
  "3018520001": { a: "475 TOMPKINS AVENUE", z: "11216", t: "36047026900", o: "FIXTURE HOLDINGS LLC", u: 24, ut: 26, y: 1931, f: 5, c: "D1", lu: "2",
    lon: -73.943348, lat: 40.681207,
    e: { hpdviol: [m(2023, 2), 3, m(2024, 1), 7, m(2025, 3), 2], hpdcomp: [m(2024, 1), 4, m(2025, 11), 1], dobviol: [m(2022, 6), 1], permits: [m(2024, 9), 1], "311": [m(2025, 7), 2], sales: [m(2019, 4), 1] } },
  "3018520005": { a: "479 TOMPKINS AVENUE", z: "11216", t: "36047026900", oh: "small", u: 2, ut: 2, y: 1899, f: 3, c: "B1", lu: "1", lon: -73.94333, lat: 40.68108,
    e: { hpdcomp: [m(2024, 3), 1] } },
  "3018520010": { a: "483 TOMPKINS AVENUE", z: "11216", t: "36047026900", o: "FIXTURE HOLDINGS LLC", u: 8, ut: 9, y: 1910, f: 4, c: "C1", lu: "2", lon: -73.94331, lat: 40.68095,
    e: { hpdviol: [m(2025, 1), 1] } },
};
await put(`${BASE}lots/301852.json`, { v: BUILDINGS_FORMAT, lots } satisfies BlockFile);
const owner = ownerKey("FIXTURE HOLDINGS LLC");
await put(`${BASE}owners/${ownerShard(owner)}.json`, {
  [owner]: { name: "FIXTURE HOLDINGS LLC", n: 2, units: 32, lots: [["3018520001", "475 TOMPKINS AVENUE", 24], ["3018520010", "483 TOMPKINS AVENUE", 8]] },
} satisfies OwnerFile);
const place: PlaceLots = { lots: 3, units: 34, top: [["3018520001", "475 TOMPKINS AVENUE", 24, 12, 22], ["3018520010", "483 TOMPKINS AVENUE", 8, 1, 1]] };
await put(`${BASE}places/tract/36047026900.json`, place);
await put(`${BASE}places/zip/11216.json`, place);
const at = root.generated_at;
const buildings: DatasetManifest = {
  schema_version: 1, dataset: "buildings", version: "fixture", refreshed_at: at, source_updated_at: {}, watermark: null, inputs: {},
  years: {}, breaks: {}, cubes: {},
  headline: { set: "fixture", plutoAsOf: "2025-10-01", owners: true, lots: 3, withEvents: 3,
    lanes: (["hpdviol", "hpdcomp", "dobviol", "permits", "sales", "311"] as const).map((key) => ({ key, sources: [], first: m(2019, 1), last: m(2025, 11), lots: 3 })) },
  files: { lots: `${BASE}lots/`, owners: `${BASE}owners/`, places: `${BASE}places/` },
  changes: { kind: "publish", summary: "Test fixture: three invented lots" },
};
await put("manifests/buildings/fixture.json", buildings);
// Invented outlines around the same block, for the 3D view (footprints.ts).
await put("manifests/footprints/fixture.json", await inventFootprints(put, at));
// One invented planned building south of the block, for the Sun view (planned.ts).
await put("manifests/planned/fixture.json", await inventPlanned(put, at));
// Invented businesses on the same block, for ⌘K business search and /biz pages (businesses.ts).
await put("manifests/businesses/fixture.json", await inventBusinesses(put, at));
await put("manifest.json", { ...root, datasets: { ...root.datasets,
  buildings: { version: "fixture", manifest: "manifests/buildings/fixture.json", refreshed_at: at },
  footprints: { version: "fixture", manifest: "manifests/footprints/fixture.json", refreshed_at: at },
  planned: { version: "fixture", manifest: "manifests/planned/fixture.json", refreshed_at: at },
  businesses: { version: "fixture", manifest: "manifests/businesses/fixture.json", refreshed_at: at } } });

// A tiny address index: real address points (no names), enough for the search box.
await mkdir(join(stage, "work"), { recursive: true });
const db = new Database(join(stage, "work/addresses.sqlite"));
db.exec(SCHEMA);
const rows: [number, string, string, number, string, string, number, number, string, string][] = [
  [3066846, "475", "TOMPKINS AVE", 3, "11216", "3053346", -73.943348, 40.681207, "36047026900", "BK0301"],
];
for (const r of rows) {
  db.prepare("INSERT INTO addr (id, house, street, boro, zip, bin, lon, lat, tract, nta) VALUES (?,?,?,?,?,?,?,?,?,?)").run(...r);
  db.prepare("INSERT INTO addr_fts (rowid, t) VALUES (?, ?)").run(r[0], ftsText(r[1], r[2], String(r[3]), r[4]));
}
db.close();
// The BIN-to-BBL shards those addresses need, so picking one links its building page.
for (const r of rows) await copy(`${manifests.binbbl!.profiles}${r[5].slice(0, 4)}.json`);

await rm(OUT, { force: true });
const tar = Bun.spawnSync(["tar", "-czf", OUT, "--sort=name", "--owner=0", "--group=0", "--numeric-owner", "--mtime=2026-01-01", "-C", stage, "bucket", "work"], { stderr: "inherit" });
if (tar.exitCode) throw new Error("tar failed");
await writeFile(join(import.meta.dir, "contents.txt"), [...files].sort().join("\n") + "\n");
await rm(stage, { recursive: true, force: true });
console.log(`${files.size} files -> ${OUT} (${(Bun.file(OUT).size / 1e6).toFixed(1)} MB)`);
