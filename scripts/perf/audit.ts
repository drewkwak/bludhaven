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
import { chromium, devices, type Page } from "@playwright/test";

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
const dir = mkdtempSync(join(tmpdir(), "audit-"));

type Item = { source?: string; description?: string; url?: string };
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
      "--chrome-flags=--headless=new --no-sandbox --disable-dev-shm-usage",
    ],
    // A run that hangs is dropped, not waited on.
    { stdout: "pipe", stderr: "pipe", timeout: 150_000 },
  );
  if (p.exitCode !== 0) return { scores: "lighthouse failed", errors: [p.stderr.toString().slice(-300)] };
  const r = JSON.parse(readFileSync(out, "utf8")) as {
    categories: Record<string, { score: number | null }>;
    audits: Record<string, { details?: { items?: Item[] } }>;
  };
  const cat = (k: string) => Math.round((r.categories[k]?.score ?? 0) * 100);
  return {
    scores: `${cat("performance")} | ${cat("accessibility")} | ${cat("best-practices")} | ${cat("seo")}`,
    errors: (r.audits["errors-in-console"]?.details?.items ?? []).map(
      (x) => `${x.source ?? "?"}: ${(x.description ?? "").slice(0, 300)}${x.url ? ` (${x.url})` : ""}`,
    ),
  };
}

/** Console errors, uncaught exceptions and failed requests while the page loads, the map starts and the page scrolls. */
async function browse(path: string, desktop: boolean) {
  const browser = await chromium.launch({ args: ["--disable-dev-shm-usage"] });
  const found: string[] = [];
  try {
    const ctx = await browser.newContext(desktop ? { viewport: { width: 1440, height: 900 } } : devices["Pixel 7"]);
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
    await p.goto(origin + path, { waitUntil: "load", timeout: 90_000 });
    await p.waitForTimeout(4000);
    // Reach for the map (it starts on intent), then scroll the page.
    const stage = p.getByRole("application").first();
    if (await stage.isVisible().catch(() => false)) {
      if (desktop) await stage.hover({ timeout: 5000 }).catch(() => {});
      else await stage.tap({ timeout: 5000 }).catch(() => {});
    }
    await p.waitForTimeout(4000);
    for (let i = 0; i < 4; i++) {
      await p.mouse.wheel(0, 900);
      await p.waitForTimeout(700);
    }
    await p.waitForTimeout(3000);
  } catch (e) {
    found.push(`audit: ${String(e).slice(0, 300)}`);
  } finally {
    await browser.close();
  }
  return [...new Set(found)];
}

const rows: string[] = [];
const notes: string[] = [];
// --form desktop or --form phone runs one (CI splits them across jobs); both by default.
const fi = process.argv.indexOf("--form");
const forms = fi > 0 ? [process.argv[fi + 1] === "desktop"] : [true, false];
for (const desktop of forms) {
  for (const [name, path] of PAGES) {
    const form = desktop ? "desktop" : "phone";
    console.log(`${name} on ${form}`);
    const lh = lighthouse(origin + path, desktop);
    const seen = await Promise.race([
      browse(path, desktop),
      new Promise<string[]>((done) => setTimeout(() => done(["audit: the browse took over 2 minutes"]), 120_000)),
    ]);
    rows.push(`| ${name} | ${form} | ${lh.scores} | ${lh.errors.length} | ${seen.length} |`);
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
