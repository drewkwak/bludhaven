// End-to-end and visual tests (G7). The production build runs in Vite's preview (the same Worker on
// workerd) against a fixture bucket cut
// from real published data (e2e/fixture), with a fake model service bound as AI (e2e/fake-ai), so a
// run needs no account and no network.
//
//   bunx playwright test -c apps/web                       run everything
//   bunx playwright test -c apps/web --update-snapshots    accept new screenshots (see e2e/README.md)
import { defineConfig, devices } from "@playwright/test";

const PORT = 5190;
const CI = !!process.env.CI;

export default defineConfig({
  testDir: "e2e",
  // *.e2e.ts, so `bun test` (which picks up *.spec.ts and *.test.ts) leaves these to Playwright.
  testMatch: "*.e2e.ts",
  outputDir: "../../test-results",
  snapshotPathTemplate: "e2e/__screenshots__/{testFilePath}/{arg}{ext}",
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  workers: CI ? 2 : undefined,
  timeout: 60_000,
  reporter: CI ? [["github"], ["html", { outputFolder: "../../playwright-report", open: "never" }]] : "list",
  expect: {
    // A question typed in the search box goes through Ask, and the live map builds its first frame in
    // one long task. On a CI runner drawing WebGL in software beside a second worker, both have
    // outlasted 15 s on many tests at once (Did you mean, page-bar questions, Near me, sunlight), so
    // every wait gets the 30 s the map and answer helpers already had. A test still fails on a wrong value.
    timeout: 30_000,
    // The map is drawn by software WebGL; anti-aliasing differs by a few pixels between runs.
    toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: "disabled", caret: "hide", scale: "css" },
  },
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    colorScheme: "dark",
    reducedMotion: "reduce",
    timezoneId: "America/New_York",
    locale: "en-US",
  },
  projects: [
    {
      name: "desktop",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        // MapLibre needs WebGL; headless Chromium draws it with SwiftShader.
        launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] },
      },
    },
  ],
  webServer: {
    // E2E_SKIP_BUILD=1 reuses dist/ from an earlier `E2E=1 vite build` (CI builds in its own step).
    command: [
      process.env.E2E_DATA_DIR ? "" : "bun e2e/fixture/unpack.ts &&",
      process.env.E2E_SKIP_BUILD ? "" : "bunx vite build &&",
      `bunx vite preview --port ${PORT} --strictPort`,
    ].join(" ").trim(),
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !CI,
    timeout: 120_000,
    stdout: "ignore",
    stderr: "pipe",
    env: {
      E2E: "1",
      WRANGLER_SEND_METRICS: "false",
      DATA_DIR: process.env.E2E_DATA_DIR ?? "apps/web/e2e/.fixture",
      ...(process.env.E2E_RECORD ? { E2E_RECORD: process.env.E2E_RECORD } : {}),
    },
  },
});
