// Unpacks the fixture (pub.tar.gz) into e2e/.fixture before the dev server starts, once per
// version of the archive. E2E_DATA_DIR (a full local bucket, for recording) skips it.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const tgz = join(import.meta.dir, "pub.tar.gz");
const out = join(import.meta.dir, "../.fixture");
const stamp = join(out, ".stamp");
const hash = new Bun.CryptoHasher("sha256")
  .update(await readFile(tgz))
  .digest("hex");
if ((await readFile(stamp, "utf8").catch(() => "")) !== hash) {
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  const r = Bun.spawnSync(["tar", "-xzf", tgz, "-C", out], {
    stderr: "inherit",
  });
  if (r.exitCode) throw new Error("could not unpack the e2e fixture");
  await writeFile(stamp, hash);
}
