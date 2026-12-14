import { describe, expect, test } from "bun:test";
import { BATCH, bodies, daySlice, englishSitemaps, entries, isCore, locs, plan, readState, statusText } from "./indexnow";

describe("IndexNow", () => {
  test("reads every loc from a sitemap index or urlset", () => {
    const xml = `<sitemapindex><sitemap><loc>https://example.org/sitemaps/pages.xml</loc></sitemap>
      <sitemap><loc> https://example.org/sitemaps/es/pages.xml </loc></sitemap></sitemapindex>`;
    expect(locs(xml)).toEqual(["https://example.org/sitemaps/pages.xml", "https://example.org/sitemaps/es/pages.xml"]);
    expect(locs("<url><loc>https://example.org/?a=1&amp;b=2</loc></url>")).toEqual(["https://example.org/?a=1&b=2"]);
  });

  test("keeps the English sitemaps and sends the core ones in full", () => {
    const kids = [
      "https://x.org/sitemaps/pages.xml",
      "https://x.org/sitemaps/es/pages.xml",
      "https://x.org/sitemaps/buildings-1.xml",
    ];
    expect(englishSitemaps(kids)).toEqual([
      "https://x.org/sitemaps/pages.xml",
      "https://x.org/sitemaps/buildings-1.xml",
    ]);
    expect(isCore("https://x.org/sitemaps/pages.xml")).toBe(true);
    expect(isCore("https://x.org/sitemaps/stories.xml")).toBe(true);
    expect(isCore("https://x.org/sitemaps/buildings-1.xml")).toBe(false);
  });

  test("a day's slice moves on each day and wraps, covering every URL once a cycle", () => {
    const all = Array.from({ length: 25 }, (_, i) => `u${i}`);
    expect(daySlice(all, 10, 0)).toEqual(all.slice(0, 10));
    expect(daySlice(all, 10, 1)).toEqual(all.slice(10, 20));
    expect(daySlice(all, 10, 2)).toEqual(all.slice(20));
    expect(daySlice(all, 10, 3)).toEqual(all.slice(0, 10));
    expect(new Set([0, 1, 2].flatMap((d) => daySlice(all, 10, d))).size).toBe(25);
    expect(daySlice(all.slice(0, 5), 10, 7)).toHaveLength(5);
  });

  test("request bodies name the host and key file and hold at most one batch", () => {
    const urls = Array.from({ length: BATCH + 1 }, (_, i) => `https://example.org/b/${i}`);
    const out = bodies("https://example.org", "abcdef0123", urls);
    expect(out).toHaveLength(2);
    expect(out[0]?.urlList).toHaveLength(BATCH);
    expect(out[0]).toMatchObject({
      host: "example.org",
      key: "abcdef0123",
      keyLocation: "https://example.org/abcdef0123.txt",
    });
    expect(out[1]?.urlList).toEqual([`https://example.org/b/${BATCH}`]);
  });

  test("statuses read as words", () => {
    expect(statusText(202)).toBe("accepted");
    expect(statusText(403)).toContain("key");
  });

  test("reads each url's lastmod", () => {
    const xml = `<urlset><url><loc>https://x.org/s/a</loc><lastmod>2026-12-10</lastmod></url>
      <url><loc>https://x.org/s/b</loc></url></urlset>`;
    expect(entries(xml)).toEqual([
      { url: "https://x.org/s/a", lastmod: "2026-12-10" },
      { url: "https://x.org/s/b", lastmod: "" },
    ]);
  });

  test("a later run the same day sends only new or changed core pages and no slice", () => {
    const core = [
      { url: "https://x.org/s/a", lastmod: "2026-12-10" },
      { url: "https://x.org/s/b", lastmod: "2026-12-11" },
    ];
    const rest = Array.from({ length: 25 }, (_, i) => `u${i}`);
    const first = plan(undefined, 5, { core, rest, per: 10 });
    expect(first.urls).toEqual(["https://x.org/s/a", "https://x.org/s/b", ...daySlice(rest, 10, 5)]);
    expect(plan(first.next, 5, { core, rest, per: 10 }).urls).toEqual([]);
    const edited = [
      { url: "https://x.org/s/a", lastmod: "2026-12-10" },
      { url: "https://x.org/s/b", lastmod: "2026-12-14" },
      { url: "https://x.org/s/c", lastmod: "" },
    ];
    expect(plan(first.next, 5, { core: edited, rest, per: 10 }).urls).toEqual(["https://x.org/s/b", "https://x.org/s/c"]);
    expect(plan(first.next, 6, { core, rest, per: 10 }).urls).toHaveLength(2 + 10);
  });

  test("a missing or broken state file reads as no state", () => {
    expect(readState(undefined)).toBeUndefined();
    expect(readState("not json")).toBeUndefined();
    expect(readState('{"day":3}')).toBeUndefined();
    expect(readState('{"day":3,"core":{}}')).toEqual({ day: 3, core: {} });
  });
});
