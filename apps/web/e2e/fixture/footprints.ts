// An invented footprints set (ADR 0022) around 475 Tompkins Avenue for the end-to-end fixture: the
// fixture's lot as a five-storey building, a row of three-storey houses either side, a block across
// the street and one taller building. Shapes and heights are made up and say so.
//
//   bun apps/web/e2e/fixture/footprints.ts --patch    add it to pub.tar.gz in place (build.ts calls inventFootprints too)
import { mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { encodeRing, footCellKey, footCellOf, footXY, type FootCell, type FootRow } from "@bludhaven/schema/footprints";
import type { DatasetManifest } from "@bludhaven/schema";

const LOT = { lon: -73.943348, lat: 40.681207 };
const BASE = "footprints/fixture/cells/";

/** Puts the cells and returns the dataset's manifest. */
export async function inventFootprints(
  put: (p: string, body: unknown) => Promise<void>,
  at: string,
): Promise<DatasetManifest> {
  const [x0, y0] = footXY(LOT.lon, LOT.lat);
  const cells = new Map<string, FootCell>();
  const add = (bbl: string | null, h: number, x: number, y: number, w: number, d: number) => {
    const ring: [number, number][] = [
      [x0 + x, y0 + y],
      [x0 + x + w, y0 + y],
      [x0 + x + w, y0 + y + d],
      [x0 + x, y0 + y + d],
    ];
    const c = footCellOf(ring[0]![0], ring[0]![1]);
    const k = footCellKey(...c);
    const row: FootRow = [bbl, Math.round(h * 10), 0, [encodeRing(ring, c)]];
    (cells.get(k) ?? cells.set(k, { v: 1, c, b: [] }).get(k)!).b.push(row);
  };
  // The lot: 18 m deep along the avenue, 17 m tall.
  add("3018520001", 17, -9, -9, 18, 18);
  for (let i = 1; i <= 8; i++) {
    add(null, 11 + (i % 3), -9, 9 + (i - 1) * 6, 14, 6);
    add(null, 11 + ((i + 1) % 3), -9, -9 - i * 6, 14, 6);
  }
  for (let i = 0; i < 10; i++) add(null, 12, 30, -54 + i * 11, 15, 11);
  add(null, 42, -60, -20, 24, 30);
  // The rest of the 5 × 5 around the lot (the sun view reads the outer ring), empty, as the real set
  // has buildings in every cell on land.
  const [cx, cy] = footCellOf(x0, y0);
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      const k = footCellKey(cx + dx, cy + dy);
      if (!cells.has(k)) cells.set(k, { v: 1, c: [cx + dx, cy + dy], b: [] });
    }
  for (const [k, c] of cells) await put(`${BASE}${k}.json`, c);
  return {
    schema_version: 1,
    dataset: "footprints",
    version: "fixture",
    refreshed_at: at,
    source_updated_at: {},
    watermark: null,
    inputs: {},
    years: {},
    breaks: {},
    cubes: {},
    files: { cells: BASE },
    headline: { buildings: 0, cells: cells.size },
    changes: { kind: "publish", summary: "Test fixture: invented outlines around one block" },
  } as DatasetManifest;
}

if (import.meta.main && process.argv.includes("--patch")) {
  const tgz = join(import.meta.dir, "pub.tar.gz");
  const stage = await mkdtemp(join(tmpdir(), "bh-foot-"));
  Bun.spawnSync(["tar", "-xzf", tgz, "-C", stage], { stderr: "inherit" });
  const PUB = join(stage, "bucket/pub");
  const added: string[] = [];
  const put = async (p: string, body: unknown) => {
    added.push(p);
    await mkdir(dirname(join(PUB, p)), { recursive: true });
    await writeFile(join(PUB, p), JSON.stringify(body));
  };
  const root = JSON.parse(await readFile(join(PUB, "manifest.json"), "utf8")) as {
    generated_at: string;
    datasets: Record<string, unknown>;
  };
  const m = await inventFootprints(put, root.generated_at);
  await put("manifests/footprints/fixture.json", m);
  await put("manifest.json", {
    ...root,
    datasets: {
      ...root.datasets,
      footprints: {
        version: "fixture",
        manifest: "manifests/footprints/fixture.json",
        refreshed_at: root.generated_at,
      },
    },
  });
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
  const listed = new Set((await readFile(join(import.meta.dir, "contents.txt"), "utf8")).split("\n").filter(Boolean));
  for (const p of added) listed.add(p);
  await writeFile(join(import.meta.dir, "contents.txt"), [...listed].sort().join("\n") + "\n");
  await rm(stage, { recursive: true, force: true });
  console.log(`footprints fixture: ${added.length} files added`);
}
