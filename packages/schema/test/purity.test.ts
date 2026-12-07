// The modules the browser bundle imports from this package must not reach Effect: its schema
// runtime is about 25 KB gzip, and the client never decodes with it (the pipeline and the server
// do). With "sideEffects": false, a module the client does not use is dropped whole; this test
// keeps the ones it does use free of Effect.
import { expect, test } from "bun:test";
import { dirname, resolve } from "node:path";

const SRC = resolve(import.meta.dir, "../src");
const CLIENT = ["format.ts", "cube.ts", "search.ts", "geo-codes.ts", "building.ts", "finding.ts", "footprints.ts", "chain.ts"];

async function reaches(file: string, seen = new Set<string>()): Promise<string[]> {
  if (seen.has(file)) return [];
  seen.add(file);
  const code = await Bun.file(file).text();
  const out: string[] = [];
  for (const m of code.matchAll(/^\s*(import|export)\s+(type\s+)?[^"']*?["']([^"']+)["']/gm)) {
    if (m[2]) continue; // type-only imports are erased
    const spec = m[3]!;
    if (spec.startsWith(".")) out.push(...(await reaches(resolve(dirname(file), spec.endsWith(".ts") ? spec : `${spec}.ts`), seen)));
    else out.push(spec);
  }
  return out;
}

test("the client's schema modules import nothing from Effect", async () => {
  for (const f of CLIENT) expect({ f, deps: (await reaches(resolve(SRC, f))).filter((d) => d === "effect" || d.startsWith("effect/")) }).toEqual({ f, deps: [] });
});

test("the package is marked free of side effects, so unused schema modules drop out", async () => {
  expect((await Bun.file(resolve(import.meta.dir, "../package.json")).json()).sideEffects).toBe(false);
});
