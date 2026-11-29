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
  await expect(page).toHaveURL(/\/b\/3018520001$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("475 Tompkins Avenue");
});

test("a question typed on a building page is about that building", async ({ page }) => {
  await open(page, "/b/3018520001");
  await page.keyboard.press("ControlOrMeta+k");
  const box = page.getByRole("searchbox", { name: /^Ask about 475 Tompkins Avenue/ });
  await expect(box).toBeFocused();
  await box.fill("Are there rats on this block?");
  await box.press("Enter");
  await expect(page).toHaveURL(/e=lot(?::|%3A)3018520001/);
  expect(page.url()).not.toContain("#ask=");
  await expect(page.getByRole("combobox", { name: "Ask about any place or dataset" })).toHaveValue("Are there rats on this block?");
});

test("a ZIP page has the command line too", async ({ page }) => {
  await open(page, "/z/11216");
  await expect(page.getByRole("searchbox", { name: /^Ask about ZIP 11216/ })).toBeVisible();
});
