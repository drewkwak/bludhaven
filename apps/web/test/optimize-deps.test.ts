// Regression test for the duplicate-React crash ("reading 'useRef'"): every bare import in the app
// and the workspace packages it uses must be pre-bundled, so Vite never re-optimizes mid-session.
import { expect, test } from "bun:test";
import { Glob } from "bun";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "../../..");
const SKIP =
  /^(@bludhaven\/|node:|cloudflare:|virtual:|@tanstack\/react-start|maplibre-gl\/dist\/)/;
const TYPE_ONLY = /^import\s+type\s/;

test("every client dependency is in optimizeDeps.include", async () => {
  const cfg = await Bun.file(
    resolve(import.meta.dir, "../vite.config.ts"),
  ).text();
  const list = /OPTIMIZE = \[([\s\S]*?)\]/.exec(cfg)![1]!;
  const included = new Set([...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]!));
  const missing = new Set<string>();
  const dirs = [
    "apps/web/src",
    "packages/map/src",
    "packages/charts/src",
    "packages/ui/src",
    "packages/schema/src",
    "packages/catalog/src",
  ];
  for (const d of dirs)
    for await (const f of new Glob(`${d}/**/*.{ts,tsx}`).scan(root)) {
      if (f.includes("server") || f.endsWith(".gen.ts")) continue;
      for (const line of (await Bun.file(resolve(root, f)).text()).split(
        "\n",
      )) {
        if (TYPE_ONLY.test(line.trim())) continue;
        const m =
          /^\s*(?:(?:import|export)\b|\}).*\bfrom "([^"./][^"]*)"|^\s*import "([^"./][^"]*)"|\bimport\("([^"./][^"]*)"\)/.exec(
            line,
          );
        const spec = m?.[1] ?? m?.[2] ?? m?.[3];
        if (!spec || SKIP.test(spec)) continue;
        const pkg = spec.startsWith("@")
          ? spec.split("/").slice(0, 2).join("/")
          : spec.split("/")[0]!;
        if (!included.has(spec) && !included.has(pkg)) missing.add(spec);
      }
    }
  expect([...missing]).toEqual([]);
});
