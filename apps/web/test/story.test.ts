// The building-sales story page (features/stories): share tags point back to this site, the page
// stays out of search engines until it is approved, and it names no address of this site.
import { describe, expect, test } from "bun:test";

const html = await Bun.file(new URL("../src/features/stories/building-sales.html", import.meta.url)).text();
const dir = new URL("../public/s/building-sales-and-construction/", import.meta.url);

describe("building-sales story", () => {
  test("share tags use the origin placeholder and the share image exists", async () => {
    for (const p of ["og:url", "og:image", "twitter:image"])
      expect(html).toMatch(new RegExp(`${p}" content="__ORIGIN__/`));
    expect(html).toContain('property="og:title"');
    expect(html).toContain('property="og:description"');
    expect(await Bun.file(new URL("og.jpg", dir)).exists()).toBe(true);
  });

  test("is not indexed and names no domain", () => {
    expect(html).toContain('<meta name="robots" content="noindex">');
    expect(html.toLowerCase()).not.toContain("pier.nyc");
    expect(html).not.toContain("workers.dev");
  });

  test("every file it asks for is in the story's folder", async () => {
    const paths = [...html.matchAll(/\/s\/building-sales-and-construction\/([\w./-]+\.(?:jpg|woff2|json))/g)].map(
      (m) => m[1]!,
    );
    expect(paths.length).toBeGreaterThan(10);
    for (const p of new Set(paths)) expect(await Bun.file(new URL(p, dir)).exists()).toBe(true);
  });
});
