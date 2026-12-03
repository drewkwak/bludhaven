// The dev server's config (vite.config.ts) loads a few app modules directly. Anything they import
// becomes a config dependency, and a change to it restarts the whole server. The compiled messages
// are rewritten whenever a translation changes, so none of these modules may import them.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const CONFIG_LOADS = [
  "src/lib/traffic.ts",
  "src/lib/gtfsrt.ts",
  "src/features/dossier/viewcode.ts",
  "src/features/traffic/live.server.ts",
  "src/features/subway/live.server.ts",
];

test("modules the dev config loads never import the compiled messages", () => {
  for (const file of CONFIG_LOADS)
    expect(readFileSync(resolve(import.meta.dir, "..", file), "utf8")).not.toContain("paraglide");
});
