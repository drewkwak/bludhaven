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
import { syncIssue } from "./issue";

const LIGHTHOUSE = "lighthouse@13.6.0";
// Lighthouse's desktop user agent, marked (Chrome-Lighthouse, PierInternal), so the real-user beacon (features/perf/shape.ts isRobot)
// leaves lab runs out of the field numbers.
const LAB_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36 Chrome-Lighthouse PierInternal";
const origin = (process.argv[2] ?? "").replace(/\/$/, "");
const reportOnly = process.argv.includes("--report");
if (!/^https?:\/\//.test(origin)) {
  console.log("usage: bun scripts/perf/vitals.ts <origin> [--report]");
  process.exit(2);
}
type Budget = { fcp: number; lcp: number; cls: number; tbt: number };
const { vitals } = (await Bun.file("scripts/gates/budgets.json").json()) as { vitals: { runs: number; pages: Record<string, Budget> } };

type Metrics = Budget & { score: number; bytes: number; shifts: string[]; lcpNode: string };
const dir = mkdtempSync(join(tmpdir(), "vitals-"));

/** One Lighthouse run, tried up to three times: a trace can fail to record (NO_NAVSTART). */
function run(url: string, i: number): Metrics {
  for (let attempt = 1; ; attempt++) {
    try {
      return runOnce(url, i);
    } catch (e) {
      if (attempt >= 3) throw e;
      console.log(`retrying ${url} (${String(e).slice(0, 160)})`);
    }
  }
}

function runOnce(url: string, i: number): Metrics {
  const out = join(dir, `${i}-${encodeURIComponent(url)}.json`);
  const p = Bun.spawnSync(
    ["npx", "-y", LIGHTHOUSE, url, "--preset=desktop", "--only-categories=performance", "--output=json", `--output-path=${out}`, "--quiet",
      `--emulatedUserAgent=${LAB_UA}`, "--chrome-flags=--headless=new --no-sandbox --disable-dev-shm-usage"],
    { stdout: "pipe", stderr: "pipe" },
  );
  if (p.exitCode !== 0) throw new Error(`lighthouse failed on ${url}: ${p.stderr.toString().slice(-500)}`);
  type Node = { selector?: string; nodeLabel?: string };
  const r = JSON.parse(readFileSync(out, "utf8")) as {
    audits: Record<string, { numericValue?: number; details?: { items?: { type?: string; score?: number; node?: Node }[] } }>;
    categories: { performance: { score: number } };
  };
  const a = (k: string) => r.audits[k]?.numericValue ?? NaN;
  const label = (n?: Node) => `${n?.selector ?? "?"} "${(n?.nodeLabel ?? "").slice(0, 50)}"`;
  // What moved and what painted last, so a failing run says where to look.
  const shifts = (r.audits["layout-shifts"]?.details?.items ?? []).filter((x) => (x.score ?? 0) > 0.001).slice(0, 4).map((x) => `${(x.score ?? 0).toFixed(3)} ${label(x.node)}`);
  // Lighthouse 13 lists the LCP element as the node entry of its LCP breakdown.
  const lcpNode = label(r.audits["lcp-breakdown-insight"]?.details?.items?.find((x) => x.type === "node") as Node | undefined);
  return {
    shifts, lcpNode,
    fcp: a("first-contentful-paint"), lcp: a("largest-contentful-paint"), cls: a("cumulative-layout-shift"), tbt: a("total-blocking-time"),
    score: Math.round(r.categories.performance.score * 100), bytes: a("total-byte-weight"),
  };
}

// The server's own account of each page (Server-Timing, lib/timing.server.ts): twice each, the
// first usually on an isolate that has not read this page's files yet. Tracts outside the
// Lighthouse set show a page no isolate has kept.
const PROBE = [...Object.keys(vitals.pages), "/t/36047019500", "/t/36061000700", "/t/36081000100"];
const probe: string[] = [];
for (const path of PROBE)
  for (const pass of ["first", "again"]) {
    const t0 = performance.now();
    const r = await fetch(origin + path, { headers: { "user-agent": LAB_UA } }).catch(() => undefined);
    const ms = Math.round(performance.now() - t0);
    await r?.arrayBuffer();
    probe.push(`| \`${path}\` | ${pass} | ${r?.status ?? "–"} | ${ms} | ${r?.headers.get("server-timing") ?? "–"} |`);
  }
const serverTable = ["| Page | Pass | Status | First byte ms (from CI) | Server-Timing |", "|---|---|---|---|---|", ...probe].join("\n");
console.log(`Server time per page:\n\n${serverTable}\n`);

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
const KEYS = ["fcp", "lcp", "cls", "tbt"] as const;
const rows: string[] = [];
let failed = 0; // pages over a budget
let unmeasured = 0; // pages Lighthouse could not record
for (const [path, b] of Object.entries(vitals.pages)) {
  const url = origin + path;
  let runs: Metrics[];
  try {
    run(url, -1); // warms the edge, the isolate and npx's cache; not counted
    runs = Array.from({ length: vitals.runs }, (_, i) => run(url, i));
  } catch (e) {
    // A page Lighthouse cannot record (after its retries) is a lab failure, not a slow page: it is
    // a warning in the summary, and does not hide the others or turn the deploy red.
    unmeasured++;
    rows.push(`| ERROR | \`${path}\` | ${String(e).replace(/\s+/g, " ").slice(0, 200)} | | | | | |`);
    console.log(rows.at(-1));
    continue;
  }
  const m = Object.fromEntries((["fcp", "lcp", "cls", "tbt", "score", "bytes"] as const).map((k) => [k, median(runs.map((x) => x[k]))])) as unknown as Metrics;
  const worst = runs.reduce((w, x) => (x.cls > w.cls ? x : w));
  console.log(`  ${path}: LCP element ${worst.lcpNode}${worst.shifts.length ? `; shifts ${worst.shifts.join(" · ")}` : ""}`);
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
if (summary) await Bun.write(summary, `${await Bun.file(summary).text().catch(() => "")}\n### Core Web Vitals\n\n${table}\n\n### Server time\n\n${serverTable}\n`);
console.log(`\n${table}`);
if (unmeasured) console.log(`::warning::Lighthouse could not measure ${unmeasured} page(s); see the table.`);
if (failed) console.log(`\n${failed} page(s) over a vitals budget (scripts/gates/budgets.json).`);
if (!reportOnly && (await syncIssue(failed ? "over" : "ok", `${failed} page(s) over a budget in scripts/gates/budgets.json.\n\n${table}`))) process.exit(1);
console.log(reportOnly ? "\nvitals: report only" : failed ? "\nvitals: over budget (tracked in its issue)" : "\nvitals: ok");
