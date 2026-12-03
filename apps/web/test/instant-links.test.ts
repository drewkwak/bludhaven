import { describe, expect, test } from "bun:test";
import { routeHref } from "../src/lib/instantLinks";

// Pages the app has: a building, places, the map. Anything else is a file or unknown.
const router = {
  getMatchedRoutes: (p: string) =>
    [
      [],
      {},
      /^\/(?:b\/\d+|n\/\w+|t\/\d+|z\/\d+|compare|places|benefits)?$/.test(p)
        ? { id: p === "/" ? "/" : "/page" }
        : undefined,
    ] as const,
};
const here = new URL("https://example.test/b/1008350041");
const go = (href: string, at = here, locale = "en") => routeHref(href, at, router, locale);

describe("which links open in place", () => {
  test("another page of the app", () => {
    expect(go("/n/MN0501")).toBe("/n/MN0501");
    expect(go("https://example.test/t/36061007600?x=1#rent")).toBe("/t/36061007600?x=1#rent");
    expect(go("/?sel=tract:36061007600")).toBe("/?sel=tract:36061007600");
  });
  test("the same building on another lot remounts as its own page", () => {
    expect(go("/b/1009720001")).toBe("/b/1009720001");
  });
  test("other sites, files and data load as the browser would", () => {
    expect(go("https://data.cityofnewyork.us/d/gpmc-yuvp")).toBeNull();
    expect(go("/api/v1/vitals")).toBeNull();
    expect(go("/pub/manifest.json")).toBeNull();
    expect(go("/sitemap.xml")).toBeNull();
    expect(go("/og/b/1008350041.png")).toBeNull();
    expect(go("mailto:someone@example.test")).toBeNull();
  });
  test("a section of the page already open scrolls instead", () => {
    expect(go("#facts")).toBeNull();
    expect(go("/b/1008350041#rent")).toBeNull();
  });
  test("a path the app has no page for gets the server's answer", () => {
    expect(go("/nope/1")).toBeNull();
  });
  test("a link into another language reloads, so every string switches", () => {
    expect(go("/es/b/1008350041")).toBeNull();
    const es = new URL("https://example.test/es/b/1008350041");
    expect(go("/es/n/MN0501", es, "es")).toBe("/es/n/MN0501");
    expect(go("/n/MN0501", es, "es")).toBeNull();
  });
});
