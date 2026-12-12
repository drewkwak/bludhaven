import { expect, test } from "bun:test";
import {
  checkAdrNumbers,
  checkBudgetRaises,
  checkImports,
  checkRootHygiene,
  extractImports,
} from "./arch";

const APPS = new Set(["api", "cron", "og", "tiles", "web"]);

test("extractImports reads static, re-export, and dynamic imports while skipping comments", () => {
  const src = `
    // import { ignored } from "../../apps/web/src/foo";
    /* export * from "../../apps/web/src/bar"; */
    import type { Obs } from "@bludhaven/schema";
    import { x } from "./local";
    export { y } from "../sibling";
    const lazy = () => import("./chunk");
  `;
  expect(extractImports(src)).toEqual(["@bludhaven/schema", "./local", "../sibling", "./chunk"]);
});

test("package DAG forbids packages/* importing apps/* via workspace or relative paths", () => {
  const bad = checkImports(
    [
      { file: "packages/ui/src/Button.tsx", imports: ["@bludhaven/web/foo", "../../../apps/web/src/bar"] },
      { file: "packages/schema/src/obs.ts", imports: ["@bludhaven/catalog", "./cube"] },
    ],
    APPS,
  );
  expect(bad).toHaveLength(2);
  expect(bad[0]).toContain("package DAG");
  expect(bad[1]).toContain("package DAG");
});

test("cross-package relative imports reject new edges while allowing documented legacy edges", () => {
  const ok = checkImports(
    [
      { file: "apps/og/src/card.ts", imports: ["../../web/src/features/dossier/types"] },
      { file: "apps/web/test/perf.test.ts", imports: ["../../../scripts/gates/imports"] },
    ],
    APPS,
  );
  expect(ok).toEqual([]);

  const bad = checkImports(
    [
      { file: "apps/web/src/newFile.ts", imports: ["../../api/src/app"] },
      { file: "packages/ui/src/card.tsx", imports: ["../../schema/src/obs"] },
    ],
    APPS,
  );
  expect(bad).toHaveLength(2);
  expect(bad[0]).toContain("cross-package relative import");
  expect(bad[1]).toContain("cross-package relative import");
});

test("checkAdrNumbers allows the 7 historical 2-file collisions and rejects any new duplicate", () => {
  expect(
    checkAdrNumbers([
      "docs/adr/0017-building-report-card.md",
      "docs/adr/0017-question-log-and-analytics.md",
      "docs/adr/0042-clean.md",
    ]),
  ).toEqual([]);

  const dupNew = checkAdrNumbers(["docs/adr/0042-first.md", "docs/adr/0042-second.md"]);
  expect(dupNew).toHaveLength(1);
  expect(dupNew[0]).toContain("0042");

  const thirdLegacy = checkAdrNumbers([
    "docs/adr/0017-a.md",
    "docs/adr/0017-b.md",
    "docs/adr/0017-c.md",
  ]);
  expect(thirdLegacy).toHaveLength(1);
  expect(thirdLegacy[0]).toContain("0017");
});

test("checkBudgetRaises enforces MAX_RAISES = 5", () => {
  expect(checkBudgetRaises(["a.json", "b.json", "c.json", "d.json", "e.json"])).toEqual([]);
  const over = checkBudgetRaises(["a.json", "b.json", "c.json", "d.json", "e.json", "f.json"]);
  expect(over).toHaveLength(1);
  expect(over[0]).toContain("max 5");
});

test("checkRootHygiene flags stray root screenshots and allows normal root files", () => {
  expect(checkRootHygiene(["README.md", "package.json", "CLAUDE.md"])).toEqual([]);
  const bad = checkRootHygiene(["README.md", "shot.png", "capture.JPG", "preview.webp"]);
  expect(bad).toHaveLength(3);
  expect(bad[0]).toContain("capture.JPG");
  expect(bad[1]).toContain("preview.webp");
  expect(bad[2]).toContain("shot.png");
});
