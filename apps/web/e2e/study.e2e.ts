// /s goes to the stories list. Only the cheapest-month draft remains at its link; removed studies go to the findings.
import { expect, test } from "@playwright/test";

test("/s leads to the stories; a draft's Studies crumb and a removed study lead to the findings", async ({ page }) => {
  await page.goto("/s");
  await expect(page).toHaveURL(/\/stories$/);
  await page.goto("/s/cheapest-month-to-rent");
  await page.getByRole("link", { name: "Studies", exact: true }).click();
  await expect(page).toHaveURL(/\/findings$/);
  await page.goto("/s/you-might-be-rent-stabilized");
  await expect(page).toHaveURL(/\/findings$/);
});
