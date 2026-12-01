// Near me: the map's own "use my location" button. The location is mocked; it must mark the reader,
// say when location is off, and never put the reader's position into the link.
import { expect, test } from "@playwright/test";
import { open } from "./helpers";

// Union Square, a public place.
const AT = { latitude: 40.7359, longitude: -73.9903 };

test.describe("with location allowed", () => {
  test.use({ geolocation: AT, permissions: ["geolocation"] });

  test("Near me flies to the reader and marks them, and the link keeps no position", async ({ page }) => {
    await open(page, "/?explore=1");
    const near = page.getByRole("button", { name: "Near me" }).first();
    await near.click();
    await expect(near).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("[data-me]")).toHaveCount(1);
    expect(page.url()).not.toContain("40.7359");
    expect(page.url()).not.toContain("73.9903");
  });
});

test.describe("with location blocked", () => {
  test.use({ permissions: [] });

  test("Near me says location is off", async ({ page }) => {
    await open(page, "/?explore=1");
    await page.getByRole("button", { name: "Near me" }).first().click();
    await expect(page.getByRole("button", { name: "Location off" })).toBeVisible();
    await expect(page.locator("[data-me]")).toHaveCount(0);
  });
});

test("outside the city, Near me says so", async ({ browser }) => {
  const ctx = await browser.newContext({
    geolocation: { latitude: 42.36, longitude: -71.06 },
    permissions: ["geolocation"],
  });
  const page = await ctx.newPage();
  await open(page, "/?explore=1");
  await page.getByRole("button", { name: "Near me" }).first().click();
  await expect(page.getByRole("button", { name: "Outside NYC" })).toBeVisible();
  await ctx.close();
});
