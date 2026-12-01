// G19 search coverage: every dataset the pipeline publishes is on the golden search list's coverage
// map (apps/web/evals/search/coverage.ts) with searches that are on the list, or is marked internal.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { COVERAGE, GRANDFATHERED } from "../../apps/web/evals/search/coverage";
import { CASES } from "../../apps/web/evals/search/cases";

/** The grandfathered datasets as of 2026-12-01. The list may only shrink. */
const FROZEN = 24;

const root = join(import.meta.dir, "../..");
const src = join(root, "packages/pipeline/src");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".ts") && !p.endsWith(".test.ts") ? [p] : [];
  });
}

/** Dataset ids the pipeline writes: `dataset: "id"` in its sources and sets (the generated tier-2 list aside). */
export function publishedIds(): Set<string> {
  const ids = new Set<string>();
  for (const f of files(src))
    for (const m of readFileSync(f, "utf8").matchAll(/\bdataset: "([a-z0-9-]+)"/g)) ids.add(m[1]!);
  return ids;
}

if (import.meta.main) check();

function check() {
  const problems: string[] = [];
  const asked = new Set(CASES.map((c) => c.q));
  const grand = new Set<string>(GRANDFATHERED);
  if (grand.size > FROZEN)
    problems.push(`the grandfathered list grew to ${grand.size}: a new dataset needs its searches instead`);
  for (const id of publishedIds()) {
    if (grand.has(id)) continue;
    const c = COVERAGE[id];
    if (!c) {
      problems.push(
        `${id}: no entry in apps/web/evals/search/coverage.ts. Add its searches to cases.ts and list them there.`,
      );
      continue;
    }
    if ("searches" in c) {
      if (!c.searches.length) problems.push(`${id}: lists no searches`);
      for (const q of c.searches)
        if (!asked.has(q)) problems.push(`${id}: "${q}" is not on the search list (cases.ts)`);
    }
  }
  for (const id of grand)
    if (COVERAGE[id]) problems.push(`${id}: has searches now, so take it off the grandfathered list`);

  if (problems.length) {
    console.error(`search coverage: ${problems.length} problem(s)\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    process.exit(1);
  }
  console.log(`search coverage: ok (${publishedIds().size} datasets, ${grand.size} grandfathered)`);
}
