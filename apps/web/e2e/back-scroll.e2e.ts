// Back on a phone returns to the spot you left. Reading pages used to scroll a box inside the body,
// so the browser had nothing to remember: Back from a neighborhood opened in the /places list, or
// from a lot on a building page, landed at the top of the page (Dec 12 phone audit). They scroll the
// document now (data-scroll="page"), the router remembers the spot, and the map's window stays fixed.
import { expect, test } from "@playwright/test";
import { open } from "./helpers";

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test("Back from a place opened in the list lands where the list was left", async ({ page }) => {
  // Wait for hydration: a scroll or tap before it is undone by the router's first render.
  await open(page, "/places");
  await page.evaluate(() => scrollTo(0, 1200));
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(1200);
  const row = page.locator('main a[href*="/n/"]').nth(20);
  await row.scrollIntoViewIfNeeded();
  const left = await page.evaluate(() => scrollY);
  await row.click();
  await expect(page).toHaveURL(/\/n\//);
  // A new page opens at its top.
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/places$/);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(left);
});

test("a building page scrolls the document on a phone, the map page does not", async ({ page }) => {
  await page.goto("/b/1009720001");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight > innerHeight)).toBe(true);
  await page.goto("/?explore=1");
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).overflow)).toBe("hidden");
});
