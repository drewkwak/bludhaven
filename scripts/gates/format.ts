// G1 format: Bun's built-in formatter (bunfig.toml), on the code files this branch adds.
// The existing tree predates the formatter, and a one-time reformat would conflict with every open
// pull request, so new files start formatted and old ones follow when the tree is quiet.
//
//   bun scripts/gates/format.ts           check (CI and `bun run gates`)
//   bun scripts/gates/format.ts --write   format them (`bun fmt` runs this)
const CODE = /^(apps|packages|scripts)\/.+\.(ts|tsx|js|mjs|json|jsonc|css)$/;
const GENERATED = /\.gen\.(ts|json)$|tokens\/data\.stylex\.ts$/;

const git = (...args: string[]) => {
  const p = Bun.spawnSync(["git", ...args], { stdout: "pipe", stderr: "pipe" });
  return p.exitCode === 0 ? p.stdout.toString().trim() : undefined;
};

/** The branch this one is measured against: the PR's base in CI, else origin/main. */
const base = (() => {
  const ref = process.env.GITHUB_BASE_REF ? `origin/${process.env.GITHUB_BASE_REF}` : "origin/main";
  return git("merge-base", ref, "HEAD") ?? ref;
})();

/** Code files added since the base: committed, staged or not yet tracked. */
export function added(): string[] {
  const out = [
    git("diff", "--name-only", "--diff-filter=A", base, "--") ?? "",
    git("ls-files", "--others", "--exclude-standard") ?? "",
  ].join("\n");
  return formattable(out.split("\n"));
}

/** The paths G1 formats: code under apps, packages or scripts, never a generated file. */
export function formattable(paths: string[]): string[] {
  return [...new Set(paths)].filter((f) => CODE.test(f) && !GENERATED.test(f)).sort();
}

if (import.meta.main) {
  const write = process.argv.includes("--write");
  const [major = 0, minor = 0] = Bun.version.split(".").map(Number);
  if (major < 1 || (major === 1 && minor < 4)) {
    console.log(`format: skipped, Bun ${Bun.version} has no built-in formatter (needs 1.4)`);
    process.exit(0);
  }
  const files = added();
  if (!files.length) {
    console.log("format: no new code files");
    process.exit(0);
  }
  const p = Bun.spawnSync(["bun", "fmt", "--no-script", write ? "--write" : "--list-different", ...files], {
    stdout: "pipe",
    stderr: "pipe",
  });
  const listed = p.stdout.toString().trim();
  if (write || p.exitCode === 0) {
    console.log(`format: ${files.length} new file${files.length === 1 ? "" : "s"} ${write ? "formatted" : "ok"}`);
    process.exit(p.exitCode ?? 0);
  }
  console.log(`format: these new files need formatting. Run bun fmt.\n${listed || p.stderr.toString()}`);
  process.exit(1);
}
