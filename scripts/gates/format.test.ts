import { expect, test } from "bun:test";
import { formattable } from "./format";

test("G1 formats new code files and never generated ones", () => {
  expect(
    formattable([
      "apps/web/src/new.tsx",
      "packages/schema/src/x.ts",
      "scripts/gates/y.ts",
      "apps/web/src/new.tsx",
      "packages/catalog/src/tier2.index.gen.json",
      "apps/web/src/routeTree.gen.ts",
      "packages/ui/src/tokens/data.stylex.ts",
      "docs/adr/0020-x.md",
      "README.md",
      "",
    ]),
  ).toEqual(["apps/web/src/new.tsx", "packages/schema/src/x.ts", "scripts/gates/y.ts"]);
});
