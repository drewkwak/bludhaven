// Lighthouse's four category scores and every browser console error, for home, a building, a
// neighborhood and the map with street cleaning, the subway and traffic cameras on, on desktop and
// on a phone, against a deployed origin. Lighthouse's "Browser errors were logged to the console"
// covers only the page load, so Playwright also opens each page, starts the map and scrolls, and
// records console errors, uncaught exceptions and failed requests from then on.
//
//   bun scripts/perf/audit.ts <origin> [--form desktop|phone]   (CI: .github/workflows/phone-vitals.yml)
//
// Reports only. SEO is listed but staging is noindex on purpose.
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, devices, type Browser, type BrowserContext, type Page } from "@playwright/test";

const LIGHTHOUSE = "lighthouse@13.6.0";
const origin = (process.argv[2] ?? "").replace(/\/$/, "");
if (!/^https?:\/\//.test(origin)) {
  console.log("usage: bun scripts/perf/audit.ts <origin>");
  process.exit(2);
}
const PAGES: [string, string][] = [
  ["home", "/"],
  ["building", "/b/1009720001"],
  ["neighborhood", "/n/BK0302"],
  ["map", "/?layers=asp,subwaymap,trafficcams,boro"],
];
/** The server renders in UTC. A timestamp from 10:00 UTC on is another day at UTC+14 (desktop runs);
 * one before 10:00 is another day at UTC-11 (phone runs). A date that hydrates differently shows (React #418). */
const zoneFor = (desktop: boolean) => (desktop ? "Pacific/Kiritimati" : "Pacific/Pago_Pago");
const dir = mkdtempSync(join(tmpdir(), "audit-"));

type Item = {
  source?: string;
  description?: string;
  url?: string;
  total?: number;
  scripting?: number;
  groupLabel?: string;
  duration?: number;
};
function lighthouse(url: string, desktop: boolean) {
  const out = join(dir, `${desktop ? "d" : "m"}-${encodeURIComponent(url)}.json`);
  const p = Bun.spawnSync(
    [
      "npx",
      "-y",
      LIGHTHOUSE,
      url,
      ...(desktop ? ["--preset=desktop"] : []),
      "--output=json",
      `--output-path=${out}`,
      "--quiet",
      // Marked as our own visit, so it stays out of the visitor counts (apps/web/src/lib/internal.server.ts).
      `--extra-headers=${JSON.stringify({ Cookie: "bh_internal=1" })}`,
      "--chrome-flags=--headless=new --no-sandbox --disable-dev-shm-usage",
    ],
    // A run that hangs is dropped, not waited on.
    { stdout: "pipe", stderr: "pipe", timeout: 150_000, env: { ...process.env, TZ: zoneFor(desktop) } },
  );
  if (p.exitCode !== 0) return { scores: "lighthouse failed", errors: [p.stderr.toString().slice(-300)], perf: "" };
  const r = JSON.parse(readFileSync(out, "utf8")) as {
    categories: Record<string, { score: number | null }>;
    audits: Record<string, { numericValue?: number; details?: { items?: Item[] } }>;
  };
  const ms = (k: string) => Math.round(r.audits[k]?.numericValue ?? 0);
  // Where Performance points went: the metrics, then the scripts and kinds of work that held the main thread.
  const boot = (r.audits["bootup-time"]?.details?.items ?? [])
    .slice(0, 5)
    .map((x) => `${(x.url ?? "").split("/").pop()} ${Math.round(x.scripting ?? x.total ?? 0)}`);
  const work = (r.audits["mainthread-work-breakdown"]?.details?.items ?? [])
    .slice(0, 4)
    .map((x) => `${x.groupLabel} ${Math.round(x.duration ?? 0)}`);
  const perf = `FCP ${ms("first-contentful-paint")} LCP ${ms("largest-contentful-paint")} TBT ${ms("total-blocking-time")} CLS ${(r.audits["cumulative-layout-shift"]?.numericValue ?? 0).toFixed(3)} SI ${ms("speed-index")}; scripts ms: ${boot.join(", ")}; main thread ms: ${work.join(", ")}`;
  const cat = (k: string) => Math.round((r.categories[k]?.score ?? 0) * 100);
  return {
    perf,
    scores: `${cat("performance")} | ${cat("accessibility")} | ${cat("best-practices")} | ${cat("seo")}`,
    errors: (r.audits["errors-in-console"]?.details?.items ?? []).map(
      (x) => `${x.source ?? "?"}: ${(x.description ?? "").slice(0, 300)}${x.url ? ` (${x.url})` : ""}`,
    ),
  };
}

/** How far a browse got, so one that runs out of time says where. */
type Run = { at: string; ctx?: BrowserContext };

/** One browser for the whole audit: a browser per page left the last one's Chromium still busy when the
 * next launched, and launches stalled on the CI runner. */
let shared: Browser | undefined;
const browserOnce = async () => (shared ??= await chromium.launch({ args: ["--disable-dev-shm-usage"], timeout: 60_000 }));

/** Console errors, uncaught exceptions and failed requests while the page loads, the map starts and the page scrolls. */
async function browse(path: string, desktop: boolean, run: Run) {
  run.at = "launch";
  const browser = await browserOnce();
  const found: string[] = [];
  run.at = "context";
  const ctx = await browser.newContext({ ...(desktop ? { viewport: { width: 1440, height: 900 } } : devices["Pixel 7"]), timezoneId: zoneFor(desktop) });
  run.ctx = ctx;
  await ctx.addCookies([{ name: "bh_internal", value: "1", url: origin }]);
  try {
    const p: Page = await ctx.newPage();
    p.on("console", (m) => {
      if (m.type() === "error")
        found.push(`console: ${m.text().slice(0, 300)}${m.location().url ? ` (${m.location().url})` : ""}`);
    });
    p.on("pageerror", (e) => found.push(`exception: ${String(e).slice(0, 300)}`));
    p.on("requestfailed", (r) => found.push(`request failed: ${r.url()} ${r.failure()?.errorText ?? ""}`));
    p.on("response", (r) => {
      if (r.status() >= 400) found.push(`HTTP ${r.status()}: ${r.url()}`);
    });
    // The HTML and its scripts, not every image and worker: on a CI runner "load" on a building page
    // could take over the whole 2 minutes, so the browse never got to the map or the scroll.
    run.at = "open";
    await p.goto(origin + path, { waitUntil: "domcontentloaded", timeout: 45_000 });
    run.at = "load";
    await p.waitForLoadState("load", { timeout: 15_000 }).catch(() => {});
    await p.waitForTimeout(4000);
    run.at = "map";
    // Reach for the map (it starts on intent), then scroll the page.
    const stage = p.getByRole("application").first();
    if (await stage.isVisible().catch(() => false)) {
      if (desktop) await stage.hover({ timeout: 5000 }).catch(() => {});
      else await stage.tap({ timeout: 5000 }).catch(() => {});
    }
    await p.waitForTimeout(4000);
    run.at = "scroll";
    for (let i = 0; i < 4; i++) {
      await p.mouse.wheel(0, 900);
      await p.waitForTimeout(700);
    }
    await p.waitForTimeout(3000);
  } catch (e) {
    found.push(`audit: ${String(e).slice(0, 300)}`);
  } finally {
    run.at = "close";
    await ctx.close().catch(() => {});
  }
  return [...new Set(found)];
}

/** A browse with a deadline. Past it, its context is closed, which ends every call still waiting on
 * a page too busy to answer (the map, drawn in software on the runner), so the next page starts clean. */
async function browseWithin(path: string, desktop: boolean, ms: number) {
  const run: Run = { at: "" };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<string[]>((done) => {
    timer = setTimeout(() => done([`audit: the browse took over ${ms / 60_000} minutes (stuck at ${run.at})`]), ms);
  });
  const seen = await Promise.race([browse(path, desktop, run), late]);
  clearTimeout(timer);
  await Promise.race([run.ctx?.close().catch(() => {}), new Promise((r) => setTimeout(r, 10_000))]);
  return seen;
}

const rows: string[] = [];
const notes: string[] = [];
// --only map audits one page.
const oi = process.argv.indexOf("--only");
const ONLY = oi > 0 ? process.argv[oi + 1] : undefined;
// --form desktop or --form phone runs one (CI splits them across jobs); both by default.
const fi = process.argv.indexOf("--form");
const forms = fi > 0 ? [process.argv[fi + 1] === "desktop"] : [true, false];
for (const desktop of forms) {
  for (const [name, path] of PAGES.filter(([n]) => !ONLY || n === ONLY)) {
    const form = desktop ? "desktop" : "phone";
    console.log(`${name} on ${form}`);
    const lh = lighthouse(origin + path, desktop);
    const seen = await browseWithin(path, desktop, 120_000);
    rows.push(`| ${name} | ${form} | ${lh.scores} | ${lh.errors.length} | ${seen.length} |`);
    console.log(`  ${lh.perf}`);
    const mine = [...lh.errors.map((e) => `- Lighthouse: ${e}`), ...seen.map((e) => `- ${e}`)];
    if (mine.length) notes.push(`**${name}, ${form}**`, ...mine);
    // As it goes, so a run cut short still shows what it found.
    console.log(`  ${rows.at(-1)}\n${mine.map((x) => `  ${x}`).join("\n")}`);
  }
}
const report = [
  `Lighthouse ${LIGHTHOUSE.split("@")[1]} and a browse of each page on ${origin}. SEO is low on staging by design (noindex).`,
  "",
  "| Page | Form | Performance | Accessibility | Best practices | SEO | Lighthouse console errors | Errors while browsing |",
  "|---|---|---|---|---|---|---|---|",
  ...rows,
  "",
  ...(notes.length ? notes : ["No console errors."]),
].join("\n");
console.log(report);
const summary = process.env.GITHUB_STEP_SUMMARY;
if (summary)
  await Bun.write(
    summary,
    `${await Bun.file(summary)
      .text()
      .catch(() => "")}\n### Lighthouse and console errors\n\n${report}\n`,
  );
process.exit(0);
