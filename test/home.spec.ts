import { expect, test } from "@playwright/test";

test("first view renders the poster, legend and year", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Rent change since 2010" }),
  ).toBeVisible();
  const img = page.locator("main img");
  await expect(img).toHaveAttribute("src", "/posters/2024-720.avif");
  await expect
    .poll(() =>
      img.evaluate(
        (el: HTMLImageElement) => el.complete && el.naturalWidth > 0,
      ),
    )
    .toBe(true);
  await expect(page.getByTestId("year")).toHaveText("2024");
  await expect(page.getByLabel("Legend")).toContainText("+15%");
  expect(errors).toEqual([]);
});

test("year steps update the URL, label and poster after hydration", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("prev").click();
  await expect(page.getByTestId("year")).toHaveText("2023");
  await expect(page).toHaveURL(/\?year=2023$/);
  await expect(page.locator("main img")).toHaveAttribute(
    "src",
    "/posters/2023-720.avif",
  );
  await page.getByTestId("next").click();
  await expect(page.getByTestId("year")).toHaveText("2024");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("next")).toBeDisabled();
});

test("slider and deep link", async ({ page }) => {
  await page.goto("/?year=2012");
  await expect(page.getByTestId("year")).toHaveText("2012");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Year", { exact: true }).fill("2016");
  await expect(page.getByTestId("year")).toHaveText("2016");
  await expect(page).toHaveURL(/\?year=2016$/);
});

test("no layout shift while loading", async ({ page, browserName }) => {
  test.skip(
    browserName !== "chromium",
    "layout-shift entries are Chromium-only",
  );
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const cls = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let sum = 0;
        new PerformanceObserver((l) => {
          for (const e of l.getEntries() as unknown as {
            value: number;
            hadRecentInput: boolean;
          }[])
            if (!e.hadRecentInput) sum += e.value;
        }).observe({ type: "layout-shift", buffered: true });
        setTimeout(() => resolve(sum), 500);
      }),
  );
  expect(cls).toBeLessThanOrEqual(0.01);
});
