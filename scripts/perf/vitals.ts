// Core Web Vitals against a running deployment: Lighthouse (desktop preset, the app is desktop
// first) on each page in budgets.json, a few runs each, the median of each metric checked against
// its budget. CI runs it on staging after every deploy; locally:
//
//   bun scripts/perf/vitals.ts http://localhost:5180          (or a `vite preview` of a build)
//   bun scripts/perf/vitals.ts http://localhost:5180 --report (print the numbers, check nothing)
//
// Lab numbers: FCP, LCP, CLS and TBT (INP's lab stand-in). Field INP needs real users.
// Lighthouse is fetched by npx at a pinned version, so it is not a dependency of the repo.
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const LIGHTHOUSE = "lighthouse@13.6.0";
const origin = (process.argv[2] ?? "").replace(/\/$/, "");
const reportOnly = process.argv.includes("--report");
if (!/^https?:\/\//.test(origin)) {
  console.log("usage: bun scripts/perf/vitals.ts <origin> [--report]");
  process.exit(2);
}
type Budget = { fcp: number; lcp: number; cls: number; tbt: number };
const { vitals } = (await Bun.file("scripts/gates/budgets.json").json()) as { vitals: { runs: number; pages: Record<string, Budget> } };

type Metrics = Budget & { score: number; bytes: number };
const dir = mkdtempSync(join(tmpdir(), "vitals-"));

function run(url: string, i: number): Metrics {
  const out = join(dir, `${i}-${encodeURIComponent(url)}.json`);
  const p = Bun.spawnSync(
    ["npx", "-y", LIGHTHOUSE, url, "--preset=desktop", "--only-categories=performance", "--output=json", `--output-path=${out}`, "--quiet",
      "--chrome-flags=--headless=new --no-sandbox"],
    { stdout: "pipe", stderr: "pipe" },
  );
  if (p.exitCode !== 0) throw new Error(`lighthouse failed on ${url}: ${p.stderr.toString().slice(-500)}`);
  const r = JSON.parse(readFileSync(out, "utf8")) as { audits: Record<string, { numericValue?: number }>; categories: { performance: { score: number } } };
  const a = (k: string) => r.audits[k]?.numericValue ?? NaN;
  return {
    fcp: a("first-contentful-paint"), lcp: a("largest-contentful-paint"), cls: a("cumulative-layout-shift"), tbt: a("total-blocking-time"),
    score: Math.round(r.categories.performance.score * 100), bytes: a("total-byte-weight"),
  };
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
const KEYS = ["fcp", "lcp", "cls", "tbt"] as const;
const rows: string[] = [];
let failed = 0;
for (const [path, b] of Object.entries(vitals.pages)) {
  const url = origin + path;
  run(url, -1); // warms the edge, the isolate and npx's cache; not counted
  const runs = Array.from({ length: vitals.runs }, (_, i) => run(url, i));
  const m = Object.fromEntries((["fcp", "lcp", "cls", "tbt", "score", "bytes"] as const).map((k) => [k, median(runs.map((x) => x[k]))])) as Metrics;
  const over = reportOnly ? [] : KEYS.filter((k) => m[k] > b[k]);
  if (over.length) failed++;
  const cell = (k: (typeof KEYS)[number]) => `${k === "cls" ? m.cls.toFixed(3) : Math.round(m[k])} / ${b[k]}${over.includes(k) ? " ✗" : ""}`;
  rows.push(`| ${over.length ? "FAIL" : "ok"} | \`${path}\` | ${cell("fcp")} | ${cell("lcp")} | ${cell("cls")} | ${cell("tbt")} | ${m.score} | ${Math.round(m.bytes / 1024)} KB |`);
  console.log(rows.at(-1));
}

const table = [
  `Lighthouse ${LIGHTHOUSE.split("@")[1]}, desktop preset, median of ${vitals.runs} runs. Value / budget.`,
  "",
  "| | Page | FCP ms | LCP ms | CLS | TBT ms | Score | Transfer |",
  "|---|---|---|---|---|---|---|---|",
  ...rows,
].join("\n");
const summary = process.env.GITHUB_STEP_SUMMARY;
if (summary) await Bun.write(summary, `${await Bun.file(summary).text().catch(() => "")}\n### Core Web Vitals\n\n${table}\n`);
console.log(`\n${table}`);
if (failed) {
  console.log(`\n${failed} page(s) over a vitals budget (scripts/gates/budgets.json).`);
  process.exit(1);
}
console.log(reportOnly ? "\nvitals: report only" : "\nvitals: ok");
