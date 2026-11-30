// Which code a precomputed place view was built with. The nightly build (bun pipeline placeviews)
// writes each place's page data from these files; the app is built with the same hash, and serves a
// precomputed view only when the two agree, so a change to how a place page is put together never
// serves views built the old way. Plain Node: vite.config and the pipeline both import it.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** The files a place view is computed from, relative to apps/web. */
export const VIEW_SOURCES = [
  "src/features/dossier/data.server.ts",
  "src/features/dossier/types.ts",
  "src/features/dossier/links.ts",
  "src/features/dossier/stand.ts",
  "src/features/dossier/stage/streetmap.server.ts",
  "src/lib/standouts.ts",
];

/** A short hash of those files' contents. */
export function viewCode(webDir: string): string {
  const h = createHash("sha256");
  for (const f of VIEW_SOURCES)
    h.update(f)
      .update("\0")
      .update(readFileSync(resolve(webDir, f)))
      .update("\0");
  return h.digest("hex").slice(0, 12);
}
