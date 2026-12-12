// Every module in @bludhaven/schema must stay dependency-free (no Effect or external runtimes),
// and the package stays marked sideEffects: false so bundlers tree-shake unused modules cleanly.
import { expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

const SRC = resolve(import.meta.dir, "../src");

async function reaches(file: string, seen = new Set<string>()): Promise<string[]> {
  if (seen.has(file)) return [];
  seen.add(file);
  const code = await Bun.file(file).text();
  const out: string[] = [];
  for (const m of code.matchAll(/^\s*(?:import|export)\s+(type\s+)?(?:[\s\S]*?\bfrom\s+)?["']([^"']+)["']\s*;?/gm)) {
    if (m[1]) continue; // type-only imports are erased
    const spec = m[2]!;
    if (spec.startsWith(".")) out.push(...(await reaches(resolve(dirname(file), spec.endsWith(".ts") ? spec : `${spec}.ts`), seen)));
    else out.push(spec);
  }
  return out;
}

test("no schema module imports external dependencies", async () => {
  const files = readdirSync(SRC).filter((f) => f.endsWith(".ts")).sort();
  for (const f of files) expect({ f, deps: await reaches(resolve(SRC, f)) }).toEqual({ f, deps: [] });
});

test("the package has no runtime dependencies and is sideEffects: false", async () => {
  const pkg = await Bun.file(resolve(import.meta.dir, "../package.json")).json();
  expect(pkg.sideEffects).toBe(false);
  expect(pkg.dependencies).toBeUndefined();
});
