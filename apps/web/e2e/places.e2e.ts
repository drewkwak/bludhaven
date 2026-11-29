import { expect, test } from "@playwright/test";
import { open } from "./helpers";

const pages = [
  { path: "/b/3018520001", h1: "475 Tompkins Avenue", shot: "building.png" },
  { path: "/t/36047026900", h1: "Tract 269", shot: "tract.png" },
  { path: "/n/BK0301", h1: "Bedford-Stuyvesant (West)", shot: "neighborhood.png" },
  { path: "/z/11216", h1: "ZIP 11216", shot: "zip.png" },
];

for (const p of pages) {
  test(`${p.path} renders on the server with its heading, canonical link and no errors`, async ({ page }) => {
    const errors = await open(page, p.path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(p.h1);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`${p.path}$`));
    expect(errors).toEqual([]);
    // The building's 3D view loads once the page is idle; shoot it drawn, so the picture is stable.
    if (p.path.startsWith("/b/")) await expect(page.getByRole("button", { name: "3D" })).toBeVisible();
    await expect(page).toHaveScreenshot(p.shot, { fullPage: true });
  });
}

test("the building rises out of the street map as a 3D model, and Plan brings the map back", async ({ page }) => {
  const errors = await open(page, "/b/3018520001");
  const model = page.getByRole("img", { name: /^3D model of 475 Tompkins Avenue: 17 metres, 5 floors/ });
  await expect(model).toBeVisible();
  await expect(page.getByText("17 m to the roof · 5 floors · 1931")).toBeVisible();
  // Arrow keys turn it.
  await model.focus();
  await page.keyboard.press("ArrowRight");
  await page.getByRole("button", { name: "Plan" }).click();
  await expect(model).toBeHidden();
  await expect(page.getByRole("img", { name: /^Street map: 475 Tompkins Avenue/ })).toBeVisible();
  await page.getByRole("button", { name: "3D" }).click();
  await expect(page.getByRole("img", { name: /^3D model of/ })).toBeVisible();
  expect(errors).toEqual([]);
});

// The sun view (ADR 0023): the fixture block is laid out on the compass, so its sides are N, E, S and W.
test("Sun shows which floors get direct sun through a day, and the clock moves it", async ({ page }) => {
  const errors = await open(page, "/b/3018520001");
  await page.getByRole("button", { name: "Sun" }).click();
  await page.getByRole("button", { name: "Dec 21" }).click();
  await expect(page.getByRole("heading", { name: /Direct sun.*Dec 21, shortest day · sunrise 7:1\d AM, sunset 4:3\d PM/ })).toBeVisible();
  const clock = page.getByRole("slider", { name: "Time of day" });
  await clock.fill("720");
  await expect(page.getByRole("img", { name: /^Sun on 475 Tompkins Avenue: 475 Tompkins Avenue, 12:00 PM · sun 2\d° up in the south/ })).toBeVisible();
  // One lane and one table row per floor of a five-storey building.
  for (let f = 1; f <= 5; f++) await expect(page.getByRole("img", { name: new RegExp(`^Floor ${f}: `) })).toBeVisible();
  await expect(page.getByRole("table")).toContainText("South side");
  await page.getByRole("button", { name: "3D" }).click();
  await expect(page.getByRole("heading", { name: /Direct sun/ })).toBeHidden();
  expect(errors).toEqual([]);
});

test("the server-rendered HTML already holds the building's facts", async ({ request }) => {
  const html = await (await request.get("/b/3018520001")).text();
  expect(html).toContain("475 Tompkins Avenue");
  expect(html).toContain("Fixture Holdings LLC");
});

test("a lot that doesn't exist says so, and isn't indexed", async ({ page }) => {
  await open(page, "/b/3018520099");
  await expect(page.getByRole("status")).toContainText("No tax lot with this number");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});

test("an address picked in the command line opens its building page", async ({ page }) => {
  await open(page, "/");
  const box = page.getByRole("combobox", { name: "Ask about any place or dataset" });
  await box.fill("475 tompkins");
  const option = page.getByRole("option", { name: /475 Tompkins Ave/ });
  await expect(option).toBeVisible();
  await option.click();
  // The picked address goes along, so the page can name the building by it.
  await expect(page).toHaveURL(/\/b\/3018520001\?a=475(%20|\+)Tompkins/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("475 Tompkins Avenue");
  // Same address as the lot's, so no "Tax lot listed as" line.
  await expect(page.getByText(/Tax lot listed as/)).toHaveCount(0);
});

test("a count clicked elsewhere opens the building page on that lane, named and lit", async ({ page }) => {
  await open(page, "/b/3018520001#lane-hpdcomp");
  const box = page.getByRole("region", { name: "What you clicked: HPD complaints" });
  await expect(box).toBeVisible();
  await expect(box).toContainText(/HPD complaints: \d+ at this building in the twelve months/);
  await expect(page.locator("#strip")).toBeInViewport();
  await page.screenshot({ path: test.info().outputPath("lane-focus.png") });
  await box.getByRole("link", { name: "Show every record type" }).click();
  await expect(box).toBeHidden();
});

test("on a narrower window the building page's columns stack instead of drawing over each other", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await open(page, "/b/3018520001");
  const mid = await page.getByRole("region", { name: "Map" }).boundingBox();
  const right = await page.getByRole("complementary", { name: "Connected records" }).boundingBox();
  expect(mid && right).toBeTruthy();
  expect(right!.y).toBeGreaterThanOrEqual(mid!.y + mid!.height - 1);
  expect(right!.height).toBeGreaterThan(100);
});
