// The hand-built story pages (features/stories): share tags point back to this site, each page is
// indexable, names no address of this site, and finds every file it asks for in its own folder.
import { describe, expect, test } from "bun:test";
import { isStory, isStorySpanish, storyAt, storySpanish } from "../src/features/stories/paths";

const STORIES = [
  { slug: "building-sales-and-construction", file: "building-sales.html", min: 10 },
  { slug: "assaults-on-asian-new-yorkers", file: "asian-assaults.html", min: 10 },
  { slug: "a-grade-restaurants", file: "a-grade-restaurants.html", min: 5 },
];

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

for (const { slug, file, min } of STORIES) {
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

    test("every file it asks for is in the story's folder", async () => {
      const re = new RegExp(`/s/${slug}/([\\w./-]+\\.(?:jpg|woff2|json))`, "g");
      const paths = [...html.matchAll(re)].map((m) => m[1]!);
      expect(paths.length).toBeGreaterThan(min);
      for (const p of new Set(paths)) expect(await Bun.file(new URL(p, dir)).exists()).toBe(true);
    });
  });
}
