// Every study is hidden for now (HIDDEN_STUDIES): none shows on the map's panel, but its link still
// opens. A removed study's link goes to the list of studies.
import { expect, test } from "@playwright/test";

test("the map's panel links no hidden study", async ({ page }) => {
  for (const nta of ["BK0101", "BK0102"]) {
    await page.goto(`/?explore=1&focus=nta:${nta}`);
    await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('a[href^="/s/"]')).toHaveCount(0);
  }
});

test("/s, a study's Studies crumb and a removed study all lead to the list of studies", async ({ page }) => {
  await page.goto("/s");
  await expect(page).toHaveURL(/\/findings#studies$/);
  await page.goto("/s/you-might-be-rent-stabilized");
  await page.getByRole("link", { name: "Studies", exact: true }).click();
  await expect(page).toHaveURL(/\/findings#studies$/);
  await page.goto("/s/is-greenpoint-toxic");
  await expect(page).toHaveURL(/\/findings#studies$/);
});
