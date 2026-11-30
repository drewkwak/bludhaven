// The invented "buildings" dataset for the end-to-end fixture: the fixture's building (lot.ts) and two
// invented neighbors, with one tract and one ZIP of lot lists, so /b/{BBL} renders without the
// building pipeline; and the tiny address index and BIN shard the search box needs to find it. Every
// count is made up and says so.
//
//   bun apps/web/e2e/fixture/buildings.ts --patch    rewrite them in pub.tar.gz in place (build.ts calls these too)
import { Database } from "bun:sqlite";
import { mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { DatasetManifest } from "@bludhaven/schema";
import {
  BUILDINGS_FORMAT,
  monthIndex,
  ownerKey,
  ownerShard,
  type BlockFile,
  type OwnerFile,
  type PlaceLots,
} from "@bludhaven/schema/building";
import { SCHEMA, ftsText } from "../../../../packages/pipeline/src/indexes/addresses";
import { LOT, NEXT, OWNED } from "./lot";

const BASE = "buildings/fixture/";
const OWNER = "FIXTURE HOLDINGS LLC";
const name = (house: string) => `${house} ${LOT.street}`;

/** Puts the lots, owners and place lists and returns the dataset's manifest. */
export async function inventBuildings(
  put: (p: string, body: unknown) => Promise<void>,
  at: string,
): Promise<DatasetManifest> {
  const m = (y: number, mo: number) => monthIndex(y, mo);
  const where = { z: LOT.zip, t: LOT.tract };
  const lots: BlockFile["lots"] = {
    [LOT.bbl]: {
      a: name(LOT.house),
      ...where,
      o: OWNER,
      u: 24,
      ut: 26,
      y: 1931,
      f: 5,
      c: "D1",
      lu: "2",
      lon: LOT.lon,
      lat: LOT.lat,
      e: {
        hpdviol: [m(2023, 2), 3, m(2024, 1), 7, m(2025, 3), 2],
        hpdcomp: [m(2024, 1), 4, m(2025, 11), 1],
        dobviol: [m(2022, 6), 1],
        permits: [m(2024, 9), 1],
        "311": [m(2025, 7), 2],
        sales: [m(2019, 4), 1],
      },
    },
    [NEXT.bbl]: {
      a: name(NEXT.house),
      ...where,
      oh: "small",
      u: 2,
      ut: 2,
      y: 1899,
      f: 3,
      c: "B1",
      lu: "1",
      lon: LOT.lon + 0.00002,
      lat: LOT.lat - 0.00013,
      e: { hpdcomp: [m(2024, 3), 1] },
    },
    [OWNED.bbl]: {
      a: name(OWNED.house),
      ...where,
      o: OWNER,
      u: 8,
      ut: 9,
      y: 1910,
      f: 4,
      c: "C1",
      lu: "2",
      lon: LOT.lon + 0.00004,
      lat: LOT.lat - 0.00026,
      e: { hpdviol: [m(2025, 1), 1] },
    },
  };
  await put(`${BASE}lots/${LOT.block}.json`, { v: BUILDINGS_FORMAT, lots } satisfies BlockFile);
  const owner = ownerKey(OWNER);
  await put(`${BASE}owners/${ownerShard(owner)}.json`, {
    [owner]: {
      name: OWNER,
      n: 2,
      units: 32,
      lots: [
        [LOT.bbl, name(LOT.house), 24],
        [OWNED.bbl, name(OWNED.house), 8],
      ],
    },
  } satisfies OwnerFile);
  const place: PlaceLots = {
    lots: 3,
    units: 34,
    top: [
      [LOT.bbl, name(LOT.house), 24, 12, 22],
      [OWNED.bbl, name(OWNED.house), 8, 1, 1],
    ],
  };
  await put(`${BASE}places/tract/${LOT.tract}.json`, place);
  await put(`${BASE}places/zip/${LOT.zip}.json`, place);
  return {
    schema_version: 1,
    dataset: "buildings",
    version: "fixture",
    refreshed_at: at,
    source_updated_at: {},
    watermark: null,
    inputs: {},
    years: {},
    breaks: {},
    cubes: {},
    headline: {
      set: "fixture",
      plutoAsOf: "2025-10-01",
      owners: true,
      lots: 3,
      withEvents: 3,
      lanes: (["hpdviol", "hpdcomp", "dobviol", "permits", "sales", "311"] as const).map((key) => ({
        key,
        sources: [],
        first: m(2019, 1),
        last: m(2025, 11),
        lots: 3,
      })),
    },
    files: { lots: `${BASE}lots/`, owners: `${BASE}owners/`, places: `${BASE}places/` },
    changes: { kind: "publish", summary: "Test fixture: three invented lots" },
  } as DatasetManifest;
}

/** The search box's address index: the fixture building's one address (invented BIN). */
export function writeAddresses(path: string) {
  const db = new Database(path);
  db.exec(SCHEMA);
  const r = [9990001, LOT.house, LOT.street, LOT.boro, LOT.zip, LOT.bin, LOT.lon, LOT.lat, LOT.tract, LOT.nta] as const;
  db.prepare(
    "INSERT INTO addr (id, house, street, boro, zip, bin, lon, lat, tract, nta) VALUES (?,?,?,?,?,?,?,?,?,?)",
  ).run(...r);
  db.prepare("INSERT INTO addr_fts (rowid, t) VALUES (?, ?)").run(r[0], ftsText(r[1], r[2], String(r[3]), r[4]));
  db.close();
}

/** The BIN-to-BBL shard the address needs, so picking it links its building page. */
export const binShard = (prefix: string) => ({
  path: `${prefix}${LOT.bin.slice(0, 4)}.json`,
  body: { [LOT.bin.slice(4)]: LOT.bbl },
});

/**
 * The basemap's detailed tiles (zoom 13 and up) were cut around the fixture's earlier block; copies
 * are placed around the building too, so its street map draws. Those streets are not its real
 * streets: the fixture's map around it is invented, like its counts.
 */
async function moveBasemap(pub: string) {
  const { PMTiles, tileIdToZxy } = await import("pmtiles");
  const { writePmtiles } = await import("./pmtiles");
  const name = (await Array.fromAsync(new Bun.Glob("tiles/basemap.*.pmtiles").scan(pub)))[0];
  if (!name) return;
  const file = Bun.file(join(pub, name));
  const bytes = new Uint8Array(await file.arrayBuffer());
  const src = {
    getKey: () => name,
    getBytes: async (o: number, l: number) => ({ data: bytes.slice(o, o + l).buffer }),
  };
  const pm = new PMTiles(src);
  const h = await pm.getHeader();
  const entries = await pm.cache.getDirectory(src, h.rootDirectoryOffset, h.rootDirectoryLength, h);
  const tiles = entries.map((e) => {
    const [z, x, y] = tileIdToZxy(e.tileId);
    return { z, x, y, data: bytes.slice(h.tileDataOffset + e.offset, h.tileDataOffset + e.offset + e.length) };
  });
  const have = new Set(tiles.map((t) => `${t.z}/${t.x}/${t.y}`));
  const copies = [];
  for (const z of new Set(tiles.filter((t) => t.z >= 13).map((t) => t.z))) {
    const at = tiles.filter((t) => t.z === z);
    const n = 2 ** z;
    const tx = Math.floor(((LOT.lon + 180) / 360) * n);
    const r = (LOT.lat * Math.PI) / 180;
    const ty = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
    if (have.has(`${z}/${tx}/${ty}`)) continue;
    const dx = tx - Math.round(at.reduce((a, t) => a + t.x, 0) / at.length);
    const dy = ty - Math.round(at.reduce((a, t) => a + t.y, 0) / at.length);
    for (const t of at) if (!have.has(`${z}/${t.x + dx}/${t.y + dy}`)) copies.push({ ...t, x: t.x + dx, y: t.y + dy });
  }
  if (copies.length) await Bun.write(join(pub, name), writePmtiles(h, await pm.getMetadata(), [...tiles, ...copies]));
  console.log(`basemap: ${copies.length} tiles copied around the building`);
}

if (import.meta.main && process.argv.includes("--patch")) {
  const tgz = join(import.meta.dir, "pub.tar.gz");
  const stage = await mkdtemp(join(tmpdir(), "bh-bldg-"));
  Bun.spawnSync(["tar", "-xzf", tgz, "-C", stage], { stderr: "inherit" });
  const PUB = join(stage, "bucket/pub");
  const listed = new Set((await readFile(join(import.meta.dir, "contents.txt"), "utf8")).split("\n").filter(Boolean));
  // The invented sets are rewritten whole; the old ones go.
  for (const dir of ["buildings/fixture", "footprints/fixture", "planned/fixture", "businesses"]) {
    await rm(join(PUB, dir), { recursive: true, force: true });
    for (const p of listed) if (p.startsWith(`${dir}/`)) listed.delete(p);
  }
  const put = async (p: string, body: unknown) => {
    listed.add(p);
    await mkdir(dirname(join(PUB, p)), { recursive: true });
    await writeFile(join(PUB, p), JSON.stringify(body));
  };
  const root = JSON.parse(await readFile(join(PUB, "manifest.json"), "utf8")) as {
    generated_at: string;
    datasets: Record<string, { manifest: string }>;
  };
  const at = root.generated_at;
  const { inventFootprints } = await import("./footprints");
  const { inventPlanned } = await import("./planned");
  const { inventBusinesses } = await import("./businesses");
  await put("manifests/buildings/fixture.json", await inventBuildings(put, at));
  await put("manifests/footprints/fixture.json", await inventFootprints(put, at));
  await put("manifests/planned/fixture.json", await inventPlanned(put, at));
  await put("manifests/businesses/fixture.json", await inventBusinesses(put, at));
  const binbbl = JSON.parse(await readFile(join(PUB, root.datasets.binbbl!.manifest), "utf8")) as { profiles: string };
  for (const p of listed)
    if (p.startsWith(binbbl.profiles)) {
      listed.delete(p);
      await rm(join(PUB, p), { force: true });
    }
  const shard = binShard(binbbl.profiles);
  await put(shard.path, shard.body);
  // The building's tract rent: no full data here, so the fixture's other tract's figures, relabeled.
  const rent = JSON.parse(await readFile(join(PUB, root.datasets.rent!.manifest), "utf8")) as { profiles: string };
  const tracts = `${rent.profiles}tract/`;
  const from = [...listed].find((p) => p.startsWith(tracts) && !p.endsWith(`${LOT.tract}.json`));
  if (from)
    await put(`${tracts}${LOT.tract}.json`, { ...JSON.parse(await readFile(join(PUB, from), "utf8")), id: LOT.tract });
  await moveBasemap(PUB);
  await rm(join(stage, "work/addresses.sqlite"), { force: true });
  writeAddresses(join(stage, "work/addresses.sqlite"));
  const tar = Bun.spawnSync(
    [
      "tar",
      "-czf",
      tgz,
      "--sort=name",
      "--owner=0",
      "--group=0",
      "--numeric-owner",
      "--mtime=2026-01-01",
      "-C",
      stage,
      "bucket",
      "work",
    ],
    { stderr: "inherit" },
  );
  if (tar.exitCode) throw new Error("tar failed");
  await writeFile(join(import.meta.dir, "contents.txt"), [...listed].sort().join("\n") + "\n");
  await rm(stage, { recursive: true, force: true });
  console.log(`buildings fixture rewritten around ${LOT.house} ${LOT.street}`);
}
