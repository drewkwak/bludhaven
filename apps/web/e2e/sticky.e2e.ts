// Sticky bars on reading pages sit in no clipping box. iPhone Safari shook a building's tab strip
// while the page scrolled (Dec 12): the page root and its column clipped sideways (overflow-x: clip),
// and a sticky bar inside a clipping box is moved out of step with the scroll. The document clips
// sideways instead (app.css), so nothing between it and a sticky bar may clip.
import { expect, test } from "@playwright/test";
import { open } from "./helpers";

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const PAGES = ["/b/1009720001", "/n/BK0401", "/z/10001", "/catalog"];

for (const path of PAGES) {
  test(`${path}: sticky bars have no clipping box around them`, async ({ page }) => {
    await open(page, path);
    const found = await page.evaluate(() => {
      const out: string[] = [];
      for (const el of document.querySelectorAll("body *")) {
        if (getComputedStyle(el).position !== "sticky") continue;
        for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
          const c = getComputedStyle(a);
          if (c.overflowX !== "visible" || c.overflowY !== "visible")
            out.push(`${el.tagName} in ${a.tagName} (${c.overflowX}/${c.overflowY})`);
        }
      }
      return { out, html: getComputedStyle(document.documentElement).overflowX };
    });
    expect(found.out).toEqual([]);
    expect(found.html).toBe("clip");
  });
}

test("the building tab strip sticks under the top bar as the page scrolls", async ({ page }) => {
  await open(page, "/b/1009720001");
  const tabs = page.getByRole("tablist");
  const start = await tabs.evaluate((el) => el.getBoundingClientRect().top + scrollY);
  // Where the top bar ends, before and after a further scroll.
  const under = () =>
    page.evaluate(() => {
      const bar = document.querySelector("[data-scroll=page] header");
      const tabs = document.querySelector("[role=tablist]");
      if (!bar || !tabs) return null;
      return Math.round(tabs.getBoundingClientRect().top - bar.getBoundingClientRect().bottom);
    });
  await page.evaluate((y) => scrollTo(0, y), start);
  await expect.poll(under).toBe(0);
  await page.evaluate(() => scrollBy(0, 200));
  await expect.poll(under).toBe(0);
});
