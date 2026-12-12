import { failureDetails, failuresByFile } from "./failures";

// The local gates, run in two phases so fast static checks overlap with route/i18n generation
// and the three heavy lanes (tests, lint+ratchet, typecheck) run side by side. CI runs the same
// plus Lighthouse, Playwright, react-doctor and gitleaks.
const BUN = process.execPath;
const OXLINT = "./node_modules/.bin/oxlint";

type Step = [name: string, cmd: string[]];

interface GateResult {
  name: string;
  ok: boolean;
  ms: number;
  text: string;
}

const FAST_GATES: Step[] = [
  ["G1 format", [BUN, "scripts/gates/format.ts"]],
  ["G2 tokens", [BUN, "scripts/gates/tokens.ts"]],
  ["G12 palettes", [BUN, "scripts/gates/palettes.ts"]],
  ["G13 secrets", [BUN, "scripts/gates/secrets.ts"]],
  ["G14 licences", [BUN, "scripts/gates/licences.ts"]],
  ["G16 private", [BUN, "scripts/gates/private.ts"]],
  ["G17 voice", [BUN, "scripts/gates/voice.ts"]],
  ["G18 copy", [BUN, "scripts/gates/copy.ts"]],
  ["G19 search coverage", [BUN, "scripts/gates/search-coverage.ts"]],
  ["G21 architecture", [BUN, "scripts/gates/arch.ts"]],
];

const ORDER = [
  "G1 format",
  "G2 lint",
  "G2 tokens",
  "G3 types",
  "G4 tests",
  "G12 palettes",
  "G13 secrets",
  "G14 licences",
  "G16 private",
  "G17 voice",
  "G18 copy",
  "G19 search coverage",
  "G20 lint ratchet",
  "G21 architecture",
];

async function runGate(name: string, cmd: string[]): Promise<GateResult> {
  const t0 = performance.now();
  const proc = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return {
    name,
    ok: code === 0,
    ms: Math.round(performance.now() - t0),
    text: `${stdout}${stderr}`,
  };
}

function printResult(r: GateResult): void {
  console.log(`${r.ok ? "pass" : "FAIL"}  ${r.name} (${r.ms} ms)`);
  if (r.ok) return;
  console.log(r.text.split("\n").slice(-25).join("\n"));
  // The tail can't name the file of a failure Bun reports as "(unnamed)", such as a hook timeout.
  if (r.name === "G4 tests") {
    for (const row of failuresByFile(r.text)) console.log(`in  ${row}`);
    const details = failureDetails(r.text);
    if (details.length > 0) console.log(["", "details:", ...details].join("\n"));
  }
}

const t0 = performance.now();

// Phase 0: generate routes/i18n (when stale) concurrently with the fast static gates.
const [routes, ...fastResults] = await Promise.all([
  runGate("routes", [BUN, "scripts/routes.ts"]),
  ...FAST_GATES.map(([name, cmd]) => runGate(name, cmd)),
]);

// Phase 1: three concurrent heavy lanes (tests | lint -> ratchet | typecheck).
const [testsResult, lintLane, typesResult] = await Promise.all([
  runGate("G4 tests", [BUN, "test"]),
  (async (): Promise<[GateResult, GateResult]> => {
    const lint = await runGate("G2 lint", [
      OXLINT,
      "--type-aware",
      "--deny-warnings",
      "apps",
      "packages",
      "scripts",
    ]);
    const ratchet = await runGate("G20 lint ratchet", [BUN, "scripts/gates/ratchet.ts"]);
    return [lint, ratchet];
  })(),
  runGate("G3 types", [BUN, "scripts/typecheck.ts", "--skip-routes"]),
]);

const byName = new Map<string, GateResult>();
for (const r of [...fastResults, testsResult, ...lintLane, typesResult]) byName.set(r.name, r);

let failed = 0;
if (!routes.ok) {
  failed++;
  printResult(routes);
}
for (const name of ORDER) {
  const r = byName.get(name);
  if (!r) continue;
  if (!r.ok) failed++;
  printResult(r);
}

console.log(`\ngates: ${failed > 0 ? `${failed} failed` : "all passed"} (${Math.round(performance.now() - t0)} ms)`);
process.exit(failed > 0 ? 1 : 0);
