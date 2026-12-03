// A link between pages opens in place (lib/instantLinks): the document stays, the next page swaps
// in, and Back returns to the one before, all without a reload.
import { expect, test } from "@playwright/test";
import { open } from "./helpers";

test("building → neighborhood → Back opens in place, without reloading the document", async ({ page }) => {
  const errors = await open(page, "/b/1009720001");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("1 Stuyvesant Oval");
  // A mark on the window survives only if the document was never replaced.
  await page.evaluate(() => ((window as unknown as { __stay: number }).__stay = 1));
  const crumb = page
    .getByRole("navigation")
    .getByRole("link")
    .filter({ hasText: /^(?!Tract)/ })
    .first();
  const name = (await crumb.textContent())!.trim();
  await crumb.hover();
  await crumb.click();
  await expect(page).toHaveURL(/\/n\/\w+$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("1 Stuyvesant Oval");
  expect(await page.evaluate(() => (window as unknown as { __stay?: number }).__stay)).toBe(1);
  expect(errors).toEqual([]);
});

test("a link to another lot starts that building's page fresh", async ({ page }) => {
  const errors = await open(page, "/b/1009720001");
  await page.evaluate(() => ((window as unknown as { __stay: number }).__stay = 1));
  // Same template, another lot: the page remounts (router defaultRemountDeps) with that lot's answer.
  await page.evaluate(() => {
    const a = document.createElement("a");
    a.href = "/b/1009720099";
    a.textContent = "another lot";
    a.id = "other-lot";
    const main = document.querySelector("main")!;
    main.insertBefore(a, main.firstChild);
  });
  await page.locator("#other-lot").click();
  await expect(page).toHaveURL(/\/b\/1009720099$/);
  await expect(page.getByRole("status")).toContainText("No tax lot with this number");
  expect(await page.evaluate(() => (window as unknown as { __stay?: number }).__stay)).toBe(1);
  expect(errors).toEqual([]);
});
