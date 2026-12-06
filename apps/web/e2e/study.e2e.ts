// Only the cheapest-month draft remains at its link; removed studies, /s and the old findings pages go to the stories.
import { expect, test } from "@playwright/test";

test("/s, a draft's crumb, a removed study and the old findings pages all lead to the stories", async ({ page }) => {
  await page.goto("/s");
  await expect(page).toHaveURL(/\/stories$/);
  await page.goto("/s/cheapest-month-to-rent");
  await page.getByRole("link", { name: "Stories", exact: true }).click();
  await expect(page).toHaveURL(/\/stories$/);
  await page.goto("/s/you-might-be-rent-stabilized");
  await expect(page).toHaveURL(/\/stories$/);
  await page.goto("/findings");
  await expect(page).toHaveURL(/\/stories$/);
  await page.goto("/f/changepoint~nypd~complaints.felony~nta~BK0101");
  await expect(page).toHaveURL(/\/stories$/);
});
