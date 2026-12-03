// Which code Ask's answers were made by. Cached answers are keyed by this hash, so a change to how
// Ask decides, plans, checks or computes an answer retires the answers the old code made, without
// anyone remembering to bump a version. Plain Node: vite.config imports it at build time.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** The files an Ask answer is made by, relative to apps/web. */
export const ASK_SOURCES = [
  "src/ask/handler.ts",
  "src/ask/calls.ts",
  "src/ask/decide.ts",
  "src/ask/loop.ts",
  "src/ask/compile.ts",
  "src/ask/recipes.ts",
  "src/ask/catalog.ts",
  "src/ask/guard.ts",
  "src/lib/askFit.ts",
  "src/lib/askShapes.ts",
  "src/lib/people.ts",
];

/** A short hash of those files' contents. */
export function askCode(webDir: string): string {
  const h = createHash("sha256");
  for (const f of ASK_SOURCES)
    h.update(f)
      .update("\0")
      .update(readFileSync(resolve(webDir, f)))
      .update("\0");
  return h.digest("hex").slice(0, 12);
}
