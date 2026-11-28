import { defineConfig, devices } from "@playwright/test";

// Page tests run against both production builds (served by scripts/serve.sh).
const local = process.env.PW_LOCAL_CHROMIUM
  ? { launchOptions: { executablePath: "/opt/pw-browsers/chromium" } }
  : {};

export default defineConfig({
  testDir: "test",
  testMatch: /.*\.spec\.ts/,
  reporter: [["list"]],
  projects: (["react", "redact"] as const).flatMap((runtime) =>
    [
      { name: "chromium", use: { ...devices["Pixel 7"], ...local } },
      { name: "firefox", use: { ...devices["Desktop Firefox"] } },
      { name: "webkit", use: { ...devices["iPhone 15"] } },
    ].map((b) => ({
      name: `${runtime}-${b.name}`,
      use: {
        ...b.use,
        baseURL:
          runtime === "react"
            ? "http://127.0.0.1:4173"
            : "http://127.0.0.1:4174",
      },
    })),
  ),
});
