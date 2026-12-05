// An invented businesses set (ADR 0024) for the end-to-end fixture, on the fixture's block: a bagel
// shop graded A after a failed first inspection, the same shop's invented DCWP license, and a
// dumpling house DOHMH closed. Names, violations and complaints are made up and say so.
//
//   bun apps/web/e2e/fixture/businesses.ts --patch    add it to pub.tar.gz in place (build.ts calls inventBusinesses too)
import { mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { DatasetManifest } from "@bludhaven/schema";
import {
  businessFiles,
  dcwpBusinesses,
  foodBusinesses,
  linkSame,
} from "../../../../packages/pipeline/src/sets/businesses";
import { LOT as AT, OWNED } from "./lot";

const LOT = {
  bbl: AT.bbl,
  building: AT.house,
  street: AT.street,
  zip: AT.zip,
  boro: AT.borough,
  lat: String(AT.lat),
  lon: String(AT.lon),
};
const CITED = "Violations were cited in the following area(s).";
const food = (o: Record<string, unknown>) => ({ ...LOT, crit: "Critical", ...o });

export const FIXTURE_BUSINESS = { food: "90000001", closed: "90000002", placeNamed: "90000003", dcwp: "BA-9000001-2024" };

/** Puts the files and returns the dataset's manifest. */
export async function inventBusinesses(
  put: (p: string, body: unknown) => Promise<void>,
  at: string,
): Promise<DatasetManifest> {
  const f = foodBusinesses([
    food({
      camis: FIXTURE_BUSINESS.food,
      dba: "OVAL'S FIXTURE BAGELS",
      cuisine: "Bagels/Pretzels",
      date: "2025-09-02T00:00:00.000",
      type: "Cycle Inspection / Initial Inspection",
      action: CITED,
      code: "04L",
      desc: "Invented for tests: evidence of mice.",
      score: "31",
      grade: "",
    }),
    food({
      camis: FIXTURE_BUSINESS.food,
      dba: "OVAL'S FIXTURE BAGELS",
      cuisine: "Bagels/Pretzels",
      date: "2025-09-02T00:00:00.000",
      type: "Cycle Inspection / Initial Inspection",
      action: CITED,
      code: "10F",
      crit: "Not Critical",
      desc: "Invented for tests: a non-food surface not kept clean.",
      score: "31",
      grade: "",
    }),
    food({
      camis: FIXTURE_BUSINESS.food,
      dba: "OVAL'S FIXTURE BAGELS",
      cuisine: "Bagels/Pretzels",
      date: "2025-10-06T00:00:00.000",
      type: "Cycle Inspection / Re-inspection",
      action: CITED,
      code: "10F",
      crit: "Not Critical",
      desc: "Invented for tests: a non-food surface not kept clean.",
      score: "9",
      grade: "A",
    }),
    food({
      camis: FIXTURE_BUSINESS.closed,
      dba: "FIXTURE DUMPLING HOUSE",
      cuisine: "Chinese",
      building: OWNED.house,
      date: "2025-11-03T00:00:00.000",
      type: "Cycle Inspection / Initial Inspection",
      action:
        "Establishment Closed by DOHMH. Violations were cited in the following area(s) and those requiring immediate action were addressed.",
      code: "04L",
      desc: "Invented for tests: evidence of mice.",
      score: "48",
      grade: "",
    }),
    // Named after a neighborhood: typing "Bushwick" must open the neighborhood, not this (QA-131).
    food({
      camis: FIXTURE_BUSINESS.placeNamed,
      dba: "BUSHWICK FIXTURE HOTEL",
      grade: "A",
    }),
  ]);
  const d = dcwpBusinesses(
    [
      {
        uid: FIXTURE_BUSINESS.dcwp,
        name: "OVALS FIXTURE BAGELS CORP",
        cat: "Tobacco Retail Dealer",
        nbr: "9000001-DCWP",
        status: "Active",
        created: "2024-03-01T00:00:00.000",
        expires: "2026-12-31T00:00:00.000",
        building: LOT.building,
        street: LOT.street,
        zip: LOT.zip,
        boro: AT.borough.toUpperCase(),
        bbl: LOT.bbl,
        lat: LOT.lat,
        lon: LOT.lon,
      },
    ],
    [
      {
        uid: FIXTURE_BUSINESS.dcwp,
        name: "OVALS FIXTURE BAGELS CORP",
        date: "2025-06-10T00:00:00.000",
        type: "Tobacco Retail Dealer",
        result: "No Violation Issued",
      },
    ],
    [
      {
        uid: FIXTURE_BUSINESS.dcwp,
        name: "OVALS FIXTURE BAGELS CORP",
        cat: "Tobacco Retail Dealer",
        date: "2025-07-15T00:00:00.000",
        complaint: "Invented for tests: overcharge",
        result: "Mediated",
        refund: "12",
      },
    ],
    new Set(),
    "2020-01-01",
  );
  const linked = linkSame(f.list, d);
  const out = businessFiles(f, d, linked, { "43nn-pn8j": "2025-11-27" });
  // Sitemap lists are plain text; the rest is JSON.
  for (const [p, body] of out.files) await put(p, p.endsWith(".txt") ? body : JSON.parse(body));
  return {
    schema_version: 1,
    dataset: "businesses",
    version: "fixture",
    refreshed_at: at,
    source_updated_at: { "43nn-pn8j": "2025-11-27" },
    watermark: null,
    inputs: {},
    years: {},
    breaks: {},
    cubes: {},
    headline: out.index.totals,
    files: {
      index: `${out.base}index.json`,
      names: `${out.base}names/`,
      detail: `${out.base}detail/`,
      lots: `${out.base}lots/`,
    },
    changes: { kind: "publish", summary: "Test fixture: three invented businesses" },
  };
}

if (import.meta.main && process.argv.includes("--patch")) {
  const tgz = join(import.meta.dir, "pub.tar.gz");
  const stage = await mkdtemp(join(tmpdir(), "bh-biz-"));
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
  await put("manifests/businesses/fixture.json", await inventBusinesses(put, root.generated_at));
  await put("manifest.json", {
    ...root,
    datasets: {
      ...root.datasets,
      businesses: {
        version: "fixture",
        manifest: "manifests/businesses/fixture.json",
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
  console.log(`businesses fixture: ${added.length} files added`);
}
