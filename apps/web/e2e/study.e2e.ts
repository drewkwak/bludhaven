// A listed study shows wherever its place does: the place page and the map's panel for the
// focused neighborhood (QA-148), and nowhere else.
import { expect, test } from "@playwright/test";

const LINK = 'a[href="/s/is-greenpoint-toxic"]';

test("the map's panel for Greenpoint links its study", async ({ page }) => {
  await page.goto("/?explore=1&focus=nta:BK0101");
  await expect(page.locator(LINK).first()).toBeVisible({ timeout: 20_000 });
});

test("a neighborhood without a study shows no study link", async ({ page }) => {
  await page.goto("/?explore=1&focus=nta:BK0102");
  await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(LINK)).toHaveCount(0);
});

test("/s and a study's Studies crumb both lead to the list of studies", async ({ page }) => {
  await page.goto("/s");
  await expect(page).toHaveURL(/\/findings#studies$/);
  await page.goto("/s/is-greenpoint-toxic");
  await page.getByRole("link", { name: "Studies", exact: true }).click();
  await expect(page).toHaveURL(/\/findings#studies$/);
});
