// The performance pieces that are plain code: the client's manifest shape check (which replaced
// Effect's decoder in the browser) and the static-import scan the first-view budget (G15) walks.
import { expect, test } from "bun:test";
import { asDataset } from "../src/lib/data";
import { staticImports } from "../../../scripts/gates/imports";

test("asDataset passes a manifest through and rejects anything else", () => {
  const m = { schema_version: 1, dataset: "hpd", version: "v", cubes: {} };
  expect(asDataset(m)).toBe(m as never);
  for (const bad of [
    null,
    "x",
    {},
    { dataset: "hpd" },
    { dataset: 1, cubes: {} },
    { dataset: "hpd", cubes: null },
  ])
    expect(() => asDataset(bad)).toThrow();
});

test("staticImports finds static chunk imports and skips dynamic ones", () => {
  const code =
    `import{a as b,c}from"./index-AB12.js";import"./side-CD34.js";export{x}from"./re-EF56.js";` +
    `const L=()=>import("./lazy-GH78.js");import*as ns from'./ns-IJ90.js'\nimport { d } from "./spaced-KL12.js";`;
  expect(staticImports(code).sort()).toEqual([
    "index-AB12.js",
    "ns-IJ90.js",
    "re-EF56.js",
    "side-CD34.js",
    "spaced-KL12.js",
  ]);
});

test("Server-Timing counts reads, kept files and the isolate's first request", async () => {
  const { keptHit, timedRead, withTiming } =
    await import("../src/lib/timing.server");
  const page = () =>
    withTiming(async () => {
      await Promise.all([
        timedRead(async () => ({ size: 2048 })),
        timedRead(async () => ({ size: 1024 })),
      ]);
      keptHit();
      return new Response("ok");
    });
  const first = (await page()).headers.get("server-timing")!;
  expect(first).toContain(`desc="2 reads, 3 KB, 1 kept"`);
  expect(first).toMatch(/^app;dur=[\d.]+, pub;dur=[\d.]+/);
  expect(first).toContain("isolate;desc=cold");
  expect((await page()).headers.get("server-timing")).toContain(
    "isolate;desc=warm",
  );
  // A response with fixed headers (a redirect) is copied, not dropped.
  const moved = await withTiming(() =>
    Response.redirect("https://example.test/", 302),
  );
  expect(moved.status).toBe(302);
  expect(moved.headers.get("server-timing")).toContain("0 reads");
});

test("the vitals beacon takes the server's isolate state, and lab browsers send none", async () => {
  const { isRobot, parseBeacon } = await import("../src/features/perf/shape");
  const m = [{ n: "TTFB", v: 120, r: "good", t: "navigate" }];
  expect(parseBeacon({ p: "/t/:id", d: "desktop", m, s: "cold" })?.s).toBe(
    "cold",
  );
  expect(parseBeacon({ p: "/t/:id", d: "desktop", m })).toBeDefined();
  expect(
    parseBeacon({ p: "/t/:id", d: "desktop", m, s: "hot" }),
  ).toBeUndefined();
  expect(
    isRobot(
      "Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/133.0 Safari/537.36 Chrome-Lighthouse",
    ),
  ).toBe(true);
  expect(
    isRobot(
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/133.0 Safari/537.36",
    ),
  ).toBe(true);
  expect(
    isRobot(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15",
    ),
  ).toBe(false);
});
