import { expect, type Page } from "@playwright/test";

/** The fixture's data was published on Nov 28, 2026; "latest full year" and similar read the clock. */
export const NOW = new Date("2026-11-29T12:00:00-05:00");

/** Loads a page at a fixed time and waits until no request is in flight. Returns uncaught errors. */
export async function open(page: Page, path: string) {
  await page.clock.setFixedTime(NOW);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  return errors;
}

/** The live map is up and its tiles and cubes have loaded. The landing shows a server-drawn picture
 * first and starts the map on intent (or when the page is quiet), so this points at the map. */
export async function mapReady(page: Page) {
  const stage = page.getByRole("application", {
    name: /^Map of New York City/,
  });
  await stage.hover();
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible();
  await page.waitForLoadState("networkidle");
}

export const commandLine = (page: Page) =>
  page.getByRole("combobox", { name: "Ask about any place or dataset" });

/** Masks for text that changes from run to run (the times casefile steps were taken). */
export const volatile = (page: Page) => [
  page.getByRole("navigation", { name: "Casefile" }),
];
