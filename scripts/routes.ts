// Generates TanStack Router's routeTree.gen.ts and Paraglide's src/paraglide/ only when their
// inputs are newer than their outputs (or with --force). Skips both in <20 ms when fresh.
import { statSync, utimesSync } from "node:fs";
import { resolve } from "node:path";
import { Glob } from "bun";

const ROOT = resolve(import.meta.dir, "..");
const WEB = resolve(ROOT, "apps/web");
const BIN = resolve(WEB, "node_modules/.bin");

function mtime(path: string): number {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return 0;
  }
}

function newest(dir: string, patterns: readonly string[]): number {
  let max = 0;
  for (const pat of patterns) {
    for (const rel of new Glob(pat).scanSync(dir)) {
      const t = mtime(resolve(dir, rel));
      if (t > max) max = t;
    }
  }
  return max;
}

async function runCmd(cmd: string[], cwd: string, stamp: string): Promise<void> {
  const proc = Bun.spawn(cmd, { cwd, stdout: "inherit", stderr: "inherit" });
  const code = await proc.exited;
  if (code !== 0) process.exit(code);
  const now = new Date();
  try {
    utimesSync(stamp, now, now);
  } catch {
    // Output missing or read-only; next run will re-check.
  }
}

const force = process.argv.includes("--force");
const routeFile = resolve(WEB, "src/routeTree.gen.ts");
const routeOut = mtime(routeFile);
const needRoutes = force || routeOut === 0 || newest(WEB, ["src/routes/**/*"]) > routeOut;

const i18nFile = resolve(WEB, "src/paraglide/messages.js");
const i18nOut = mtime(i18nFile);
const needI18n = force || i18nOut === 0 || newest(WEB, ["messages/*.json", "project.inlang/*"]) > i18nOut;

const tasks: Promise<void>[] = [];
if (needRoutes) tasks.push(runCmd([process.execPath, resolve(BIN, "tsr"), "generate"], WEB, routeFile));
if (needI18n) {
  tasks.push(
    runCmd(
      [
        process.execPath,
        resolve(BIN, "paraglide-js"),
        "compile",
        "--project",
        "./project.inlang",
        "--outdir",
        "./src/paraglide",
        "--silent",
      ],
      WEB,
      i18nFile,
    ),
  );
}
if (tasks.length > 0) await Promise.all(tasks);
