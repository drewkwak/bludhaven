import { expect, test } from "@playwright/test";

// The one-time offer to read Pier in the browser's language (lib/langOffer): drawn after load in that
// language, never a redirect, and gone for good once answered.

test.describe("a Spanish browser", () => {
  test.use({ locale: "es-MX" });

  test("is offered Spanish once, and the link opens the same page in Spanish", async ({ page }) => {
    await page.goto("/");
    const offer = page.locator("[data-lang-offer=es]");
    await expect(offer).toBeVisible();
    await expect(offer).toHaveAttribute("lang", "es");
    await expect(page).toHaveURL(/\/$/u);
    await offer.getByRole("link", { name: "Cambiar a español" }).click();
    await expect(page).toHaveURL(/\/es\/?$/u);
    await page.goto("/");
    await page.waitForTimeout(1500);
    await expect(page.locator("[data-lang-offer]")).toHaveCount(0);
  });

  test("a dismissed offer stays away", async ({ page }) => {
    await page.goto("/");
    await page.locator("[data-lang-offer=es]").getByRole("button", { name: "No, gracias" }).click();
    await expect(page.locator("[data-lang-offer]")).toHaveCount(0);
    await page.reload();
    await page.waitForTimeout(1500);
    await expect(page.locator("[data-lang-offer]")).toHaveCount(0);
  });

  test("a Spanish page offers nothing", async ({ page }) => {
    await page.goto("/es");
    await page.waitForTimeout(1500);
    await expect(page.locator("[data-lang-offer]")).toHaveCount(0);
  });
});

test.describe("a Taiwan browser", () => {
  test.use({ locale: "zh-TW" });

  test("is offered Traditional Chinese", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("[data-lang-offer=zh-hant]")).toContainText("用中文瀏覽 Pier？");
  });
});

test("an English browser sees no offer", async ({ page }) => {
  await page.goto("/es");
  await page.waitForTimeout(1500);
  await expect(page.locator("[data-lang-offer]")).toHaveCount(0);
});
