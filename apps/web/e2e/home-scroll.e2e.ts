// The home guide on a phone scrolls the document, like every reading page, so Safari's toolbar
// shrinks, the status-bar tap goes to the top and Back returns to the spot. A laptop keeps the
// guide beside a fixed map.
import { expect, test } from "@playwright/test";
import { open } from "./helpers";

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true });

  test("the home page scrolls the document", async ({ page }) => {
    await open(page, "/");
    await page.mouse.wheel(0, 500);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
  });
});

test("on a laptop the home page keeps the body fixed", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "/");
  expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).toBe("hidden");
});
