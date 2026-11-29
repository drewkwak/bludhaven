import { expect, test } from "@playwright/test";
import { open } from "./helpers";

// Known bug, found by this test: /catalog lists only the manifests the first page inlines (rent and
// NYCHA), so it says "2 live datasets" while the root manifest has 431. test.fail keeps the run
// green until it is fixed, and turns red the day it passes, so the marker gets removed.
test("the catalog lists every published dataset", async ({ page }) => {
  test.fail(
    true,
    "/catalog reads boot.datasets, which holds only the inlined core manifests",
  );
  await open(page, "/catalog");
  await expect(page.getByText(/\b4\d\d live datasets/)).toBeVisible({
    timeout: 5_000,
  });
});

test("the catalog page renders", async ({ page }) => {
  await open(page, "/catalog");
  await expect(
    page.getByRole("heading", { level: 1, name: "Catalog" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Median gross rent" }),
  ).toBeVisible();
  await expect(page).toHaveScreenshot("catalog.png", { fullPage: true });
});
