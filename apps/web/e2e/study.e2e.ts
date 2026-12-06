// Only the cheapest-month draft remains at its link; removed studies and /s go to the findings.
import { expect, test } from "@playwright/test";

test("/s, a draft's Studies crumb and a removed study all lead to the findings", async ({ page }) => {
  await page.goto("/s");
  await expect(page).toHaveURL(/\/findings$/);
  await page.goto("/s/cheapest-month-to-rent");
  await page.getByRole("link", { name: "Studies", exact: true }).click();
  await expect(page).toHaveURL(/\/findings$/);
  await page.goto("/s/you-might-be-rent-stabilized");
  await expect(page).toHaveURL(/\/findings$/);
});
