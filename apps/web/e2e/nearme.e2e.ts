// Near me: the map's own "use my location" button. The location is mocked; it must mark the reader,
// say when location is off, and never put the reader's position into the link.
import { expect, test } from "@playwright/test";
import { mapReady, open } from "./helpers";
import { LOT } from "./fixture/lot";

// Union Square, a public place.
const AT = { latitude: 40.7359, longitude: -73.9903 };

test.describe("with location allowed", () => {
  test.use({ geolocation: AT, permissions: ["geolocation"] });

  test("Near me flies to the reader and marks them, and the link keeps no position", async ({ page }) => {
    await open(page, "/?explore=1");
    const near = page.getByRole("button", { name: "Near me" }).first();
    await near.click();
    await expect(near).toHaveAttribute("aria-pressed", "true");
    // The dot is drawn on the live map, which starts on this press and only takes the marker once
    // it is ready: on a CI runner drawing WebGL in software that has outlasted 15 s (see mapReady).
    await expect(page.locator("[data-me]")).toHaveCount(1, { timeout: 30_000 });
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

// The hash carries what a shared link shows beside the view (#hk= help kinds, #hn= a named place):
// moving the map rewrites the view's query, and must not drop it.
test("moving the map keeps the link's hash", async ({ page }) => {
  await open(page, `/?layers=boro&z=15/${LOT.lat}/${LOT.lon}#hk=legal&hn=Bronx`);
  await mapReady(page);
  const canvas = (await page.locator("canvas.maplibregl-canvas").boundingBox())!;
  await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
  await page.mouse.down();
  await page.mouse.move(canvas.x + canvas.width / 2 - 120, canvas.y + canvas.height / 2 - 40, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => location.search)).not.toContain(`${LOT.lon}`);
  expect(await page.evaluate(() => location.hash)).toBe("#hk=legal&hn=Bronx");
});
