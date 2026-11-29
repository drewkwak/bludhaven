// An invented planned set (ADR 0025) for the end-to-end fixture: one 16-story building planned on
// the block south of 475 Tompkins Avenue, so the Sun view has something to put on the street. The
// job, lot, address and height are made up and say so.
//
//   bun apps/web/e2e/fixture/planned.ts --patch    add it to pub.tar.gz in place (build.ts calls inventPlanned too)
import { mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { encodeRing, footCellOf, footXY } from "@bludhaven/schema/footprints";
import { planTileKey, planTileOf, type PlanTile } from "@bludhaven/schema/planned";
import type { DatasetManifest } from "@bludhaven/schema";

const LOT = { lon: -73.943348, lat: 40.681207 };
const BASE = "planned/fixture/tiles/";

/** Puts the tile and returns the dataset's manifest. */
export async function inventPlanned(
  put: (p: string, body: unknown) => Promise<void>,
  at: string,
): Promise<DatasetManifest> {
  const [x0, y0] = footXY(LOT.lon, LOT.lat);
  // 30 m by 24 m, starting 40 m south of the lot's middle.
  const ring: [number, number][] = [
    [x0 - 15, y0 - 64],
    [x0 + 15, y0 - 64],
    [x0 + 15, y0 - 40],
    [x0 - 15, y0 - 40],
  ];
  const cell = footCellOf(ring[0]![0], ring[0]![1]);
  const t = planTileOf(ring[0]![0], ring[0]![1]);
  const tile: PlanTile = {
    v: 1,
    t,
    b: [
      [
        "B09999999",
        "3018529999",
        520,
        16,
        "permitted",
        "2026-09-01",
        "1 FIXTURE PLACE",
        cell,
        [encodeRing(ring, cell)],
      ],
    ],
  };
  await put(`${BASE}${planTileKey(...t)}.json`, tile);
  return {
    schema_version: 1,
    dataset: "planned",
    version: "fixture",
    refreshed_at: at,
    source_updated_at: {},
    watermark: null,
    inputs: {},
    years: {},
    breaks: {},
    cubes: {},
    files: { tiles: BASE },
    headline: { buildings: 1, permitted: 1, tiles: 1 },
    changes: { kind: "publish", summary: "Test fixture: one invented planned building" },
  } as DatasetManifest;
}

if (import.meta.main && process.argv.includes("--patch")) {
  const tgz = join(import.meta.dir, "pub.tar.gz");
  const stage = await mkdtemp(join(tmpdir(), "bh-plan-"));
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
  await put("manifests/planned/fixture.json", await inventPlanned(put, root.generated_at));
  await put("manifest.json", {
    ...root,
    datasets: {
      ...root.datasets,
      planned: { version: "fixture", manifest: "manifests/planned/fixture.json", refreshed_at: root.generated_at },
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
  console.log(`planned fixture: ${added.length} files added`);
}
