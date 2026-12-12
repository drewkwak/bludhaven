// bun apps/web/evals/search/fixture.ts — copies the published files the golden search list reads
// from a full local build (PUB_DIR) into evals/search/pub, the small copy CI runs it against.
// Run it again when a search starts reading a file the copy lacks (the run prints MISSING).
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { CASES } from "./cases";
import { answerOf } from "./answer";
import { loadEnv, missing, stubFetch, used } from "./harness";
import { ADDRESSES } from "./addresses";

const from = process.env.PUB_DIR!;
const to = join(import.meta.dir, "pub");
stubFetch(from, ADDRESSES);
const env = await loadEnv(from);
for (const c of CASES) await answerOf(c.q, env).catch(() => undefined);
const root = JSON.parse(readFileSync(join(from, "manifest.json"), "utf8")) as {
  datasets: Record<string, { manifest: string }>;
};
const core = ["rent", "geo", "nycha"].map((id) => root.datasets[id]!.manifest);
rmSync(to, { recursive: true, force: true });
for (const p of ["manifest.json", ...core, ...used.values()]) {
  mkdirSync(dirname(join(to, p)), { recursive: true });
  // JSON without its spacing: the copy is committed.
  // Coordinates to 3 decimals (about 100 m): enough to place a search, and no exact spot in the repository.
  if (p.endsWith(".json"))
    writeFileSync(
      join(to, p),
      JSON.stringify(JSON.parse(readFileSync(join(from, p), "utf8")), (_, v) =>
        typeof v === "number" && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v,
      ) + "\n",
    );
  else cpSync(join(from, p), join(to, p));
}
console.log(
  `${used.size + 1 + core.length} files copied${missing.size ? `; not in the build: ${[...missing].join(" ")}` : ""}`,
);
