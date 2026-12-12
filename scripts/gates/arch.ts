// G21 architecture guardrail: keeps the workspace DAG, cross-package boundaries, ADR numbering,
// budget-raise cap, and repository root clean so structural drift fails fast in Phase 0.
import { Glob } from "bun";
import { dirname, relative, resolve } from "node:path";
import { MAX_RAISES } from "./raises";

/** Existing historical ADR number collisions; any new duplicate (or a 3rd file on these) fails. */
export const LEGACY_ADR_COLLISIONS: ReadonlySet<string> = new Set([
  "0017",
  "0019",
  "0022",
  "0026",
  "0030",
  "0033",
  "0034",
]);

/**
 * Documented legacy edges where `packages/pipeline` reaches into `apps/web` (precomputed place-view
 * code hash coupling and one pipeline parity test). Zero edges are allowed from any other package,
 * and zero new edges may be added here.
 */
export const LEGACY_PKG_TO_APP: ReadonlySet<string> = new Set([
  "packages/pipeline/src/placeviews/run.ts -> apps/web/src/features/dossier/data.server",
  "packages/pipeline/src/placeviews/run.ts -> apps/web/src/features/dossier/viewcode",
  "packages/pipeline/test/sets.test.ts -> apps/web/src/lib/tripPlan",
]);

/**
 * Documented legacy relative imports crossing a workspace package boundary. Ratchet-capped at this
 * exact set: removing entries is always encouraged, adding any new cross-package relative import fails.
 */
export const LEGACY_CROSS_PACKAGE_RELATIVE: ReadonlySet<string> = new Set([
  "apps/og/src/card.ts -> apps/web/src/features/dossier/format",
  "apps/og/src/card.ts -> apps/web/src/features/dossier/types",
  "apps/og/src/worker.ts -> apps/web/src/features/dossier/data.server",
  "apps/og/test/card.test.ts -> apps/web/src/features/dossier/types",
  "apps/web/e2e/fixture/build.ts -> apps/tiles/src/handler",
  "apps/web/e2e/fixture/buildings.ts -> packages/pipeline/src/indexes/addresses",
  "apps/web/e2e/fixture/businesses.ts -> packages/pipeline/src/sets/businesses",
  "apps/web/src/features/poster/poster.server.ts -> apps/tiles/src/handler",
  "apps/web/src/server.ts -> apps/api/src/app",
  "apps/web/src/server.ts -> apps/tiles/src/handler",
  "apps/web/test/i18n.test.ts -> packages/catalog/src/names.es",
  "apps/web/test/map-cut.test.ts -> apps/tiles/src/handler",
  "apps/web/test/perf.test.ts -> scripts/gates/imports",
  "apps/web/test/tile-retry.test.ts -> apps/tiles/src/handler",
  "apps/web/vite.config.ts -> apps/api/src/app",
  "apps/web/vite.config.ts -> apps/api/src/node-db",
  "apps/web/vite.config.ts -> apps/tiles/src/handler",
  "packages/pipeline/src/placeviews/run.ts -> apps/web/src/features/dossier/data.server",
  "packages/pipeline/src/placeviews/run.ts -> apps/web/src/features/dossier/viewcode",
  "packages/pipeline/src/sources/points/tier2.ts -> packages/catalog/src/details",
  "packages/pipeline/test/catalog-fixes.test.ts -> packages/catalog/src/tier2.details.gen.json",
  "packages/pipeline/test/catalog-fixes.test.ts -> packages/catalog/src/tier2.fixes",
  "packages/pipeline/test/catalog-fixes.test.ts -> packages/catalog/src/tier2.index.gen.json",
  "packages/pipeline/test/sets.test.ts -> apps/web/src/lib/tripPlan",
]);

const IMPORT_RE =
  /(?:\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(?:^|[\s;{}()])(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/gm;

const SCREENSHOT_RE = /\.(png|jpe?g|webp)$/i;

/** Extract static and dynamic import specifiers from TypeScript source, skipping comments. */
export function extractImports(source: string): string[] {
  const out: string[] = [];
  for (const m of source.matchAll(IMPORT_RE)) {
    const spec = m[1] ?? m[2];
    if (spec) out.push(spec);
  }
  return out;
}

function packageOf(relPath: string): string | null {
  const m = /^(apps|packages)\/[^/]+/.exec(relPath);
  return m ? m[0] : null;
}

function normalizeTarget(file: string, spec: string): string {
  return relative("/", resolve("/", dirname(file), spec));
}

export interface FileImports {
  file: string;
  imports: readonly string[];
}

function checkEdge(file: string, pkg: string, spec: string, appNames: ReadonlySet<string>): string | null {
  if (pkg.startsWith("packages/") && spec.startsWith("@bludhaven/")) {
    const targetName = spec.slice("@bludhaven/".length).split("/")[0] ?? "";
    if (appNames.has(targetName)) {
      return `package DAG: ${file} imports app package "${spec}"`;
    }
  }
  if (!spec.startsWith(".")) return null;
  const target = normalizeTarget(file, spec);
  if (packageOf(target) === pkg) return null;
  const edge = `${file} -> ${target}`;
  if (pkg.startsWith("packages/") && target.startsWith("apps/") && !LEGACY_PKG_TO_APP.has(edge)) {
    return `package DAG: ${edge} (packages/* must not import apps/*)`;
  }
  if (!LEGACY_CROSS_PACKAGE_RELATIVE.has(edge)) {
    return `cross-package relative import: ${edge} (use a workspace package export instead)`;
  }
  return null;
}

/** Check package DAG and cross-package relative import boundaries. */
export function checkImports(entries: readonly FileImports[], appNames: ReadonlySet<string>): string[] {
  const violations: string[] = [];
  for (const { file, imports } of entries) {
    const pkg = packageOf(file);
    if (!pkg) continue;
    for (const spec of imports) {
      const err = checkEdge(file, pkg, spec, appNames);
      if (err) violations.push(err);
    }
  }
  return violations;
}

/** Forbid duplicate ADR numbers beyond the 7 historical 2-file collisions. */
export function checkAdrNumbers(files: readonly string[]): string[] {
  const byNum = new Map<string, string[]>();
  for (const file of files) {
    const m = /(?:^|\/)(\d{4})-[^/]+\.md$/.exec(file);
    if (!m?.[1]) continue;
    const list = byNum.get(m[1]) ?? [];
    list.push(file);
    byNum.set(m[1], list);
  }
  const violations: string[] = [];
  for (const [num, list] of [...byNum.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const maxAllowed = LEGACY_ADR_COLLISIONS.has(num) ? 2 : 1;
    if (list.length > maxAllowed) {
      violations.push(`duplicate ADR ${num}: ${list.sort().join(", ")}`);
    }
  }
  return violations;
}

/** Reinforce MAX_RAISES in Phase 0 so unfolded budget raises never pile up unnoticed. */
export function checkBudgetRaises(files: readonly string[]): string[] {
  if (files.length <= MAX_RAISES) return [];
  return [
    `budget-raises has ${files.length} files (max ${MAX_RAISES}); fold them into scripts/gates/budgets.json and delete them`,
  ];
}

/** Forbid stray screenshots committed at the repository root. */
export function checkRootHygiene(rootFiles: readonly string[]): string[] {
  return rootFiles
    .filter((f) => !f.includes("/") && SCREENSHOT_RE.test(f))
    .sort()
    .map((f) => `stray root image: ${f} (remove or move out of repo root)`);
}

async function run(): Promise<void> {
  const appNames = new Set(
    [...new Glob("apps/*/package.json").scanSync(".")].map((p) => p.split("/")[1] ?? "").filter(Boolean),
  );
  const sourceFiles = [...new Glob("{apps,packages}/**/*.{ts,tsx}").scanSync(".")]
    .filter(
      (f) =>
        !f.includes("/node_modules/") &&
        !f.includes("/dist/") &&
        !f.includes("/.output/") &&
        !f.includes("/paraglide/"),
    )
    .sort();
  const entries = await Promise.all(
    sourceFiles.map(async (file): Promise<FileImports> => ({
      file,
      imports: extractImports(await Bun.file(file).text()),
    })),
  );
  const adrFiles = [...new Glob("docs/adr/*.md").scanSync(".")];
  const raiseFiles = [...new Glob("scripts/gates/budget-raises/*.json").scanSync(".")];
  const rootFiles = [...new Glob("*").scanSync({ cwd: ".", onlyFiles: true })];

  const violations = [
    ...checkImports(entries, appNames),
    ...checkAdrNumbers(adrFiles),
    ...checkBudgetRaises(raiseFiles),
    ...checkRootHygiene(rootFiles),
  ];

  if (violations.length > 0) {
    for (const v of violations) console.log(`arch: ${v}`);
    console.log(`arch: ${violations.length} violation(s)`);
    process.exit(1);
  }
  console.log(
    `arch: ok (${sourceFiles.length} files, ${adrFiles.length} ADRs, ${raiseFiles.length}/${MAX_RAISES} raises)`,
  );
}

if (import.meta.main) {
  await run();
}
