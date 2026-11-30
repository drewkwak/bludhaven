// Re-invents only the fixture's businesses (businesses.ts) inside pub.tar.gz, for a change to the
// invented businesses when no full local bucket is at hand for build.ts:
//
//   bun apps/web/e2e/fixture/rebusiness.ts
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { decodeRoot } from "@bludhaven/schema";
import { inventBusinesses } from "./businesses";

const OUT = join(import.meta.dir, "pub.tar.gz");
const stage = await mkdtemp(join(tmpdir(), "bh-fixture-"));
const PUB = join(stage, "bucket/pub");
const run = (args: string[]) => {
  if (Bun.spawnSync(args, { stderr: "inherit" }).exitCode) throw new Error(`${args[0]} failed`);
};
run(["tar", "-xzf", OUT, "-C", stage]);
await rm(join(PUB, "businesses"), { recursive: true, force: true });
const listed = (await readFile(join(import.meta.dir, "contents.txt"), "utf8"))
  .split("\n")
  .filter((p) => p && !p.startsWith("businesses/") && !p.startsWith("manifests/businesses/"));
const files = new Set(listed);
async function put(p: string, body: unknown) {
  files.add(p);
  await mkdir(dirname(join(PUB, p)), { recursive: true });
  await writeFile(join(PUB, p), typeof body === "string" || body instanceof Uint8Array ? body : JSON.stringify(body));
}
const root = decodeRoot(JSON.parse(await readFile(join(PUB, "manifest.json"), "utf8")));
await put("manifests/businesses/fixture.json", await inventBusinesses(put, root.datasets.businesses!.refreshed_at));
await rm(OUT, { force: true });
run([
  "tar",
  "-czf",
  OUT,
  "--sort=name",
  "--owner=0",
  "--group=0",
  "--numeric-owner",
  "--mtime=2026-01-01",
  "-C",
  stage,
  "bucket",
  "work",
]);
await writeFile(join(import.meta.dir, "contents.txt"), [...files].sort().join("\n") + "\n");
await rm(stage, { recursive: true, force: true });
console.log(`businesses re-invented -> ${OUT}`);
