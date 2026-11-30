import { expect, test } from "@playwright/test";
import { mapReady, open } from "./helpers";

test("the landing view draws rent change by tract, with its legend and the city dossier", async ({ page }) => {
  const errors = await open(page, "/?explore=1");
  await mapReady(page);
  await expect(page.getByText("Rent change after inflation").first()).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Dossier" }).getByRole("heading", { name: "New York City", exact: true })).toBeVisible();
  await expect(page.getByText(/2,325 tracts/)).toBeVisible();
  expect(errors).toEqual([]);
  await expect(page).toHaveScreenshot("landing.png");
});

test("the timeline and lens chips change the view through the URL", async ({ page }) => {
  await open(page, "/?lens=amount&year=2015");
  await mapReady(page);
  await expect(page.getByRole("group", { name: "The question, as chips" })).toContainText("2011–15");
  // A rent level is drawn faded where the survey's margin is wide (ADR 0019), and the strip says so.
  await expect(page.getByText(/Faded where the survey's margin is wide/)).toBeVisible();
  await expect(page).toHaveScreenshot("rent-amount-2015.png");
});
