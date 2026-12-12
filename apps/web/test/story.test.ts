// The hand-built story pages (features/stories): share tags point back to this site, each page is
// indexable, names no address of this site, and finds every file it asks for in its own folder.
import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { isStory, isStorySpanish, storyAt, storySpanish } from "../src/features/stories/paths";
import { withLd } from "../src/features/stories/ld";
import { isClaim, uncovered } from "./storyClaims";
import type { StoryCard } from "../src/features/stories/list";
import stories from "../src/features/stories/stories.json";

/** Stories published before the search rules (Dec 12, 2026) keep their titles and descriptions. */
const SEARCH_RULES_FROM = "2026-12-12";

const STORIES = stories.map((s) => {
  const slug = s.path.slice("/s/".length);
  return { slug, file: `${slug}.html`, min: 3, story: s satisfies StoryCard };
});

test("every story in stories.json has its page, and every page has its entry", () => {
  const pages = readdirSync(new URL("../src/features/stories/", import.meta.url)).filter((f) => f.endsWith(".html"));
  expect(pages.sort()).toEqual(STORIES.map((s) => s.file).sort());
  for (const s of stories) expect(s.path).toMatch(/^\/s\/[a-z0-9-]+$/);
});

describe("story addresses", () => {
  test("a story is found with or without a trailing slash", () => {
    for (const { slug } of STORIES) {
      expect(String(storyAt(`/s/${slug}`))).toBe(`/s/${slug}`);
      expect(String(storyAt(`/s/${slug}/`))).toBe(`/s/${slug}`);
    }
    expect(isStory("/s/not-a-story")).toBe(false);
    expect(isStory("/s")).toBe(false);
  });

  test("the Spanish address is told apart from the story, so it can send readers to the English page", () => {
    for (const { slug } of STORIES)
      for (const p of [`/es/s/${slug}`, `/es/s/${slug}/`]) {
        expect(isStorySpanish(p)).toBe(true);
        expect(String(storySpanish(p))).toBe(`/s/${slug}`);
        expect(isStory(p)).toBe(false);
      }
    expect(isStorySpanish("/s/building-sales-and-construction")).toBe(false);
  });
});

for (const { slug, file, min, story } of STORIES) {
  const html = await Bun.file(new URL(`../src/features/stories/${file}`, import.meta.url)).text();
  const dir = new URL(`../public/s/${slug}/`, import.meta.url);

  describe(`story ${slug}`, () => {
    test("share tags use the origin placeholder and the share image exists", async () => {
      for (const p of ["og:url", "og:image", "twitter:image"])
        expect(html).toMatch(new RegExp(`${p}" content="__ORIGIN__/`));
      expect(html).toContain('property="og:title"');
      expect(html).toContain('property="og:description"');
      expect(await Bun.file(new URL("og.jpg", dir)).exists()).toBe(true);
    });

    test("is indexable and names no domain", () => {
      expect(html).not.toContain('content="noindex"');
      expect(html.toLowerCase()).not.toContain("pier.nyc");
      expect(html).not.toContain("workers.dev");
    });

    // A story never ends a visit: each has a way into Pier about the reader's own place (a lookup
    // box that opens a page through /go, the workspace hand-off, or a building or business page).
    test("has a way into Pier", () => {
      expect(/\/go\?|via=page#|["'`]\/b\/|["'`]\/biz\//.test(html)).toBe(true);
    });

    // Search and AI answers: what Google shows, what answer engines quote, and the text a crawler
    // that runs no script still reads.
    test("is findable: one h1, its own canonical, a search-length title and description", () => {
      expect(html.match(/<h1\b/g)?.length).toBe(1);
      expect(html).toContain(`<link rel="canonical" href="__ORIGIN__/s/${slug}">`);
      expect(html).toMatch(/<html lang="en"/);
      if (story.date < SEARCH_RULES_FROM) return;
      const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? "";
      const description = /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? "";
      expect(title.length).toBeLessThanOrEqual(70);
      expect(description.length).toBeGreaterThanOrEqual(110);
      expect(description.length).toBeLessThanOrEqual(160);
    });

    test("every chart carries its finding as text, for crawlers that run no script", () => {
      const empty = [...html.matchAll(/<figure\b([^>]*)>([\s\S]*?)<\/figure>/g)].filter(
        (m) => !(m[2] ?? "").replace(/<[^>]+>|\s/g, "") && !/aria-label="[^"]{20,}"/.test(m[1] ?? ""),
      );
      expect(empty.map((m) => m[1])).toEqual([]);
    });

    test("shares the same card version as the stories list", () => {
      if (story.date < SEARCH_RULES_FROM) return;
      const v = /og\.jpg\?v=(\d+)/.exec(story.card)?.[1];
      for (const m of html.matchAll(/og\.jpg\?v=(\d+)/g)) expect(m[1]).toBe(v);
    });

    test("opens on a full-screen photo that fills any window height", () => {
      if (story.date < SEARCH_RULES_FROM) return;
      const rule = /\.(?:opener|hero)\{position:relative;([^}]*)\}/.exec(html)?.[1] ?? "";
      expect(rule).toContain("height:100svh");
      expect(rule).not.toContain("max-height");
    });

    test("carries one complete NewsArticle and breadcrumb", () => {
      const out = withLd(html, story, "https://example.org");
      const blocks = [...out.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
      expect(blocks.length).toBe(1);
      const parsed: unknown = JSON.parse(blocks[0]?.[1] ?? "{}");
      const isRec = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
      const graph = isRec(parsed) && Array.isArray(parsed["@graph"]) ? parsed["@graph"].filter(isRec) : [];
      const article = graph.find((g) => g["@type"] === "NewsArticle") ?? {};
      for (const k of ["headline", "description", "image", "datePublished", "dateModified", "author", "publisher", "mainEntityOfPage"])
        expect(article[k]).toBeTruthy();
      expect(String(article.headline).length).toBeLessThanOrEqual(110);
      expect(graph.some((g) => g["@type"] === "BreadcrumbList")).toBe(true);
    });

    test("every file it asks for is in the story's folder", async () => {
      const re = new RegExp(`/s/${slug}/([\\w./-]+\\.(?:jpg|woff2|json))`, "g");
      const paths = [...html.matchAll(re)].map((m) => m[1]!);
      expect(paths.length).toBeGreaterThan(min);
      for (const p of new Set(paths)) expect(await Bun.file(new URL(p, dir)).exists()).toBe(true);
    });
  });
}

describe("story claims", () => {
  // Every first/only/record/trend/cause sentence must be checked against the data by the story's build,
  // which writes <slug>.claims.json and fails on any false claim. Stories from the search rules on.
  for (const { slug, file, story } of STORIES) {
    if (story.date < SEARCH_RULES_FROM) continue;
    test(`${slug} checks every claim it makes`, async () => {
      const dir = new URL("../src/features/stories/", import.meta.url);
      const claimsFile = Bun.file(new URL(`${slug}.claims.json`, dir));
      expect(await claimsFile.exists()).toBe(true);
      const raw: unknown = await claimsFile.json();
      const claims = Array.isArray(raw) ? raw.filter(isClaim) : [];
      expect(claims.length).toBeGreaterThan(0);
      for (const c of claims) expect(`${c.result}: ${c.text}`).toBe(`pass: ${c.text}`);
      const html = await Bun.file(new URL(file, dir)).text();
      expect(uncovered(html, claims)).toEqual([]);
    });
  }
});
