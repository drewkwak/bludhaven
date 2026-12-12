// Shared Lighthouse runner, throttled Moto G Power Playwright helper and summary writer for scripts/perf/.
import { readFileSync } from "node:fs";
import type { Browser, BrowserContext, Page } from "@playwright/test";

export const LIGHTHOUSE = "lighthouse@13.6.0";
export const LIGHTHOUSE_VERSION = LIGHTHOUSE.split("@")[1] ?? LIGHTHOUSE;

/** Desktop Lighthouse user agent marked (Chrome-Lighthouse, PierInternal) so field beacons ignore lab runs. */
export const LAB_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36 Chrome-Lighthouse PierInternal";

/** Lighthouse's mobile profile: Moto G Power, slow 4G, 4x CPU. */
export const PHONE = { width: 412, height: 823, dpr: 1.75, cpu: 4, rttMs: 150, downKbps: 1638.4, upKbps: 750 } as const;

export const PHONE_UA =
  "Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Mobile Safari/537.36 Chrome-Lighthouse PierInternal";

export interface LighthouseOpts {
  url: string;
  outPath: string;
  desktop?: boolean;
  onlyPerformance?: boolean;
  userAgent?: string;
  extraHeaders?: Record<string, string>;
  timeoutMs?: number;
  env?: Record<string, string | undefined>;
}

export interface LighthouseResult {
  ok: boolean;
  stderr: string;
  report?: unknown;
}

export function runLighthouse(opts: LighthouseOpts): LighthouseResult {
  const args = ["npx", "-y", LIGHTHOUSE, opts.url];
  if (opts.desktop) args.push("--preset=desktop");
  if (opts.onlyPerformance) args.push("--only-categories=performance");
  args.push("--output=json", `--output-path=${opts.outPath}`, "--quiet");
  if (opts.userAgent) args.push(`--emulatedUserAgent=${opts.userAgent}`);
  if (opts.extraHeaders) args.push(`--extra-headers=${JSON.stringify(opts.extraHeaders)}`);
  args.push("--chrome-flags=--headless=new --no-sandbox --disable-dev-shm-usage");
  const p = Bun.spawnSync(args, {
    stdout: "pipe",
    stderr: "pipe",
    timeout: opts.timeoutMs,
    env: opts.env,
  });
  if (p.exitCode !== 0) return { ok: false, stderr: p.stderr.toString() };
  return { ok: true, stderr: "", report: JSON.parse(readFileSync(opts.outPath, "utf8")) as unknown };
}

export async function openThrottledPhone(browser: Browser): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({
    viewport: { width: PHONE.width, height: PHONE.height },
    deviceScaleFactor: PHONE.dpr,
    isMobile: true,
    hasTouch: true,
    userAgent: PHONE_UA,
  });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: PHONE.cpu });
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: PHONE.rttMs,
    downloadThroughput: (PHONE.downKbps * 1024) / 8,
    uploadThroughput: (PHONE.upKbps * 1024) / 8,
  });
  return { ctx, page };
}

export function median(xs: readonly number[]): number {
  if (xs.length === 0) return NaN;
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? NaN;
}

export function medianNullable(xs: readonly (number | null)[]): number | null {
  const v = xs.filter((x): x is number => x !== null).sort((a, b) => a - b);
  return v.length > 0 ? (v[Math.floor(v.length / 2)] ?? null) : null;
}

export async function appendSummary(heading: string, body: string): Promise<void> {
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (!summary) return;
  const prev = await Bun.file(summary)
    .text()
    .catch(() => "");
  await Bun.write(summary, `${prev}\n### ${heading}\n\n${body}\n`);
}
