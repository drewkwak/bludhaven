import { expect, test } from "@playwright/test";
import { open } from "./helpers";

const pages = [
  { path: "/b/3018520001", h1: "475 Tompkins Avenue", shot: "building.png" },
  { path: "/t/36047026900", h1: "Tract 269", shot: "tract.png" },
  {
    path: "/n/BK0301",
    h1: "Bedford-Stuyvesant (West)",
    shot: "neighborhood.png",
  },
  { path: "/z/11216", h1: "ZIP 11216", shot: "zip.png" },
];

for (const p of pages) {
  test(`${p.path} renders on the server with its heading, canonical link and no errors`, async ({
    page,
  }) => {
    const errors = await open(page, p.path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(p.h1);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      new RegExp(`${p.path}$`),
    );
    expect(errors).toEqual([]);
    await expect(page).toHaveScreenshot(p.shot, { fullPage: true });
  });
}

test("the server-rendered HTML already holds the building's facts", async ({
  request,
}) => {
  const html = await (await request.get("/b/3018520001")).text();
  expect(html).toContain("475 Tompkins Avenue");
  expect(html).toContain("Fixture Holdings LLC");
});

test("a lot that doesn't exist says so, and isn't indexed", async ({
  page,
}) => {
  await open(page, "/b/3018520099");
  await expect(page.getByRole("status")).toContainText(
    "No tax lot with this number",
  );
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    /noindex/,
  );
});

test("an address typed in the command line leads to its building page", async ({
  page,
}) => {
  await open(page, "/");
  const box = page.getByRole("combobox", {
    name: "Ask about any place or dataset",
  });
  await box.fill("475 tompkins");
  const option = page.getByRole("option", { name: /475 Tompkins Ave/ });
  await expect(option).toBeVisible();
  await option.click();
  const link = page.getByRole("link", {
    name: /Building · tax lot 3018520001/,
  });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/\/b\/3018520001$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "475 Tompkins Avenue",
  );
});
