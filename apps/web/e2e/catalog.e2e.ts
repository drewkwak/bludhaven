import { expect, test } from "@playwright/test";
import { open } from "./helpers";

// The catalog once read only the manifests the first page inlines (rent and NYCHA) and said
// "2 live datasets" while the root manifest had 431. It now reads every manifest on the server.
test("the catalog lists every published dataset", async ({ page }) => {
  await open(page, "/catalog");
  await expect(page.getByText(/\b4\d\d live datasets/)).toBeVisible();
  // One row per dataset, rendered on the server with its source.
  const rows = page.locator("main section");
  expect(await rows.count()).toBeGreaterThan(400);
  await expect(rows.first().getByRole("heading", { level: 2 })).toHaveText("Median gross rent");
  await expect(rows.first().getByRole("link", { name: /Census|American Community Survey/ })).toBeVisible();
});

test("the catalog page renders", async ({ page }) => {
  await open(page, "/catalog");
  await expect(page.getByRole("heading", { level: 1, name: "Catalog" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Median gross rent" })).toBeVisible();
  // The first screen only: the full page is 400-odd rows tall.
  await expect(page).toHaveScreenshot("catalog.png");
});
