// A browser that can't draw the live map (WebGL off or missing) says so, instead of "Drawing map…"
// over an empty stage for good. Own file: the browser starts without 3D APIs for every test in it.
import { expect, test } from "@playwright/test";
import { hydrated, open } from "./helpers";

test.use({ launchOptions: { args: ["--disable-3d-apis"] } });

test("a browser that can't draw the live map says so", async ({ page }) => {
  await open(page, "/?explore=1");
  await hydrated(page);
  await page.locator("[role=application]").first().hover();
  await expect(page.getByRole("status").filter({ hasText: "can't draw the map" })).toBeVisible();
});
