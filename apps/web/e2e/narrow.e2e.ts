// Small fixes from the Dec 13 phone review: the narrowest phone has no sideways scroll on document
// pages, and the stories list shows each headline once.
import { expect, test } from "@playwright/test";
import { open } from "./helpers";

test.describe("at 320 px", () => {
  test.use({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });

  for (const path of ["/accessibility", "/benefits"])
    test(`${path} has no sideways scroll`, async ({ page }) => {
      await open(page, path);
      const wide = await page.evaluate(() => {
        const w = document.documentElement.clientWidth;
        return [...document.querySelectorAll("header *, dl *")].filter((el) => el.getBoundingClientRect().right > w + 1)
          .length;
      });
      expect(wide).toBe(0);
    });
});

test("the stories list shows the plain cover photo, not the share card with its headline", async ({ page }) => {
  await open(page, "/stories");
  const pics = page.locator("main ol img");
  await expect(pics.first()).toBeVisible();
  for (const src of await pics.evaluateAll((els) => els.map((el) => el.getAttribute("src") ?? "")))
    expect(src).not.toMatch(/og\.jpg/);
});
