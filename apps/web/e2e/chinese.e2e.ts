import { expect, test, type Page } from "@playwright/test";
import { LOT } from "./fixture/lot";
import { open } from "./helpers";

// Chinese text reaches the browser only on Chinese pages (ADR 0037, lib/lazyText.ts): the browser's
// production build moves it into one file per script, which a Chinese page loads before it hydrates.

const HAN = /[一-鿿]/u;

/** The scripts' text files this page asked for. */
function chineseFiles(page: Page) {
  const urls: string[] = [];
  page.on("request", (r) => {
    const file = new URL(r.url()).pathname.split("/").pop() ?? "";
    if (/zh-han[st]/u.test(file)) urls.push(file);
  });
  return urls;
}

test("a Chinese page hydrates in Chinese and keeps Chinese on the next page", async ({ page }) => {
  const files = chineseFiles(page);
  const errors = await open(page, `/zh-hans/b/${LOT.bbl}`);
  expect(errors).toEqual([]);
  expect(files.some((f) => f.startsWith("zh-hans"))).toBe(true);
  expect(files.some((f) => f.startsWith("zh-hant"))).toBe(false);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await page.locator("main").innerText()).toMatch(HAN);
  // A link to the neighborhood renders the next page in the browser, still in Chinese.
  await page.locator('a[href^="/zh-hans/n/"]:visible').first().click();
  await expect(page).toHaveURL(/\/zh-hans\/n\//u);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Stuyvesant Town-Peter Cooper Village");
  await expect(page.locator("main")).toContainText(HAN);
});

test("English and Spanish pages download no Chinese text", async ({ page }) => {
  const files = chineseFiles(page);
  for (const path of [`/b/${LOT.bbl}`, `/es/b/${LOT.bbl}`]) {
    expect(await open(page, path)).toEqual([]);
    expect(await page.locator("main").innerText()).not.toMatch(HAN);
  }
  expect(files).toEqual([]);
});
