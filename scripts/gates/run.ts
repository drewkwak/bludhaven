import { failureDetails, failuresByFile } from "./failures";

// The local gates, in order. CI runs the same plus Lighthouse, Playwright, react-doctor and gitleaks.
const steps: [string, string[]][] = [
  ["G1 format", ["bun", "scripts/gates/format.ts"]],
  ["G2 lint", ["bunx", "oxlint", "--type-aware", "--deny-warnings", "apps", "packages", "scripts"]],
  ["G2 tokens", ["bun", "scripts/gates/tokens.ts"]],
  ["G3 types", ["bun", "run", "typecheck"]],
  ["G4 tests", ["bun", "test"]],
  ["G12 palettes", ["bun", "scripts/gates/palettes.ts"]],
  ["G13 secrets", ["bun", "scripts/gates/secrets.ts"]],
  ["G16 private", ["bun", "scripts/gates/private.ts"]],
  ["G18 copy", ["bun", "scripts/gates/copy.ts"]],
  ["G14 licences", ["bun", "scripts/gates/licences.ts"]],
  ["G17 voice", ["bun", "scripts/gates/voice.ts"]],
  ["G19 search coverage", ["bun", "scripts/gates/search-coverage.ts"]],
];
let failed = 0;
for (const [name, cmd] of steps) {
  const p = Bun.spawnSync(cmd, { stdout: "pipe", stderr: "pipe" });
  const ok = p.exitCode === 0;
  if (!ok) failed++;
  console.log(`${ok ? "pass" : "FAIL"}  ${name}`);
  if (!ok) {
    const text = p.stdout.toString() + p.stderr.toString();
    console.log(text.split("\n").slice(-25).join("\n"));
    // The tail can't name the file of a failure Bun reports as "(unnamed)", such as a hook timeout.
    if (name === "G4 tests") {
      for (const row of failuresByFile(text)) console.log(`in  ${row}`);
      // The errors themselves, which the tail leaves out when other files report after the failure.
      const details = failureDetails(text);
      if (details.length) console.log(["", "Failure details:", ...details].join("\n"));
    }
  }
}
process.exit(failed ? 1 : 0);
