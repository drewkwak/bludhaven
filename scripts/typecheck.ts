// Runs TypeScript type-checking across every workspace project in parallel using the native tsgo
// binary directly (skipping the Node wrapper per project). Pass --skip-routes when routes/i18n
// were already generated in an earlier phase.
import { existsSync, readdirSync } from "node:fs";
import { availableParallelism } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = resolve(import.meta.dir, "..");
const PRIORITY = ["apps/web", "packages/map", "packages/pipeline"];
const FIXED = [".", "apps/og", "apps/api", "apps/cron", "apps/tiles"];

function projects(): string[] {
  const pkgDir = resolve(ROOT, "packages");
  const pkgs = readdirSync(pkgDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(resolve(pkgDir, d.name, "tsconfig.json")))
    .map((d) => `packages/${d.name}`)
    .sort();
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const p of [...PRIORITY, ...FIXED, ...pkgs]) {
    if (!seen.has(p) && existsSync(resolve(ROOT, p, "tsconfig.json"))) {
      seen.add(p);
      ordered.push(p);
    }
  }
  return ordered;
}

function isNoArgFn(v: unknown): v is () => unknown {
  return typeof v === "function";
}

async function resolveTsc(): Promise<string> {
  const helper = resolve(ROOT, "node_modules/typescript/lib/getExePath.js");
  try {
    const mod: unknown = await import(pathToFileURL(helper).href);
    if (typeof mod === "object" && mod !== null && "default" in mod && isNoArgFn(mod.default)) {
      const exe = mod.default();
      if (typeof exe === "string" && existsSync(exe)) return exe;
    }
  } catch {
    // Fall back to the local .bin wrapper when getExePath is unavailable.
  }
  return resolve(ROOT, "node_modules/.bin/tsc");
}

interface Result {
  project: string;
  ok: boolean;
  ms: number;
  output: string;
}

async function checkProject(exe: string, project: string): Promise<Result> {
  const t0 = performance.now();
  const proc = Bun.spawn([exe, "-p", project, "--noEmit"], {
    cwd: ROOT,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return {
    project,
    ok: code === 0,
    ms: Math.round(performance.now() - t0),
    output: `${stdout}${stderr}`.trim(),
  };
}

if (import.meta.main) {
  if (!process.argv.includes("--skip-routes")) {
    const prep = Bun.spawn([process.execPath, resolve(ROOT, "scripts/routes.ts")], {
      cwd: ROOT,
      stdout: "inherit",
      stderr: "inherit",
    });
    const code = await prep.exited;
    if (code !== 0) process.exit(code);
  }

  const t0 = performance.now();
  const exe = await resolveTsc();
  const list = projects();
  const concurrency = Math.max(1, Math.min(6, availableParallelism()));
  const results: (Result | undefined)[] = Array.from({ length: list.length });
  let next = 0;

  async function worker(): Promise<void> {
    while (next < list.length) {
      const idx = next++;
      const project = list[idx];
      if (project === undefined) break;
      results[idx] = await checkProject(exe, project);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, () => worker()));

  let failed = 0;
  for (const r of results) {
    if (!r || r.ok) continue;
    failed++;
    console.error(`FAIL  typecheck ${r.project} (${r.ms} ms)`);
    if (r.output) console.error(r.output);
  }
  const totalMs = Math.round(performance.now() - t0);
  if (failed > 0) {
    console.error(`typecheck: ${failed} of ${list.length} project(s) failed (${totalMs} ms)`);
    process.exit(1);
  }
  console.log(`typecheck: ok (${list.length} projects, ${totalMs} ms)`);
}
