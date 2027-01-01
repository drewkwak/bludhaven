// Businesses by name (ADR 0024), through the real ⌘K bar: a name typed the way people type it
// (apostrophe or not, part of a word) lists the business; Enter on a whole name opens its page.
// The fixture's businesses are invented (fixture/businesses.ts).
import { expect, test } from "@playwright/test";
import { commandLine, open } from "./helpers";

test("a business name typed in part lists it; picking it opens its page", async ({ page }) => {
  const errors = await open(page, "/?explore=1");
  const box = commandLine(page);
  await box.click();
  await box.fill("fixture bag");
  const option = page.getByRole("option", { name: /Oval's Fixture Bagels/ });
  await expect(option).toBeVisible();
  await expect(option).toContainText("Grade A");
  // The best match is chosen; the arrow keys move through the rest (the same shop's DCWP record).
  await expect(option).toHaveAttribute("aria-selected", "true");
  await box.press("ArrowDown");
  await expect(page.getByRole("option", { name: /Ovals Fixture Bagels Corp/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await box.press("ArrowUp");
  await box.press("Enter");
  await expect(page).toHaveURL(/\/biz\/90000001$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Oval's Fixture Bagels");
  expect(errors).toEqual([]);
});

test("Enter on a whole name, without an apostrophe, opens the business", async ({ page }) => {
  await open(page, "/?explore=1");
  const box = commandLine(page);
  await box.click();
  await box.fill("ovals fixture bagels health grade");
  await box.press("Enter");
  await expect(page).toHaveURL(/\/biz\/90000001$/);
});

test("the restaurant page shows its grade, inspections, violations, the building and the same business at DCWP", async ({
  page,
}) => {
  const errors = await open(page, "/biz/90000001");
  const main = page.getByRole("main");
  await expect(main.getByText(/Its posted grade is A/)).toBeVisible();
  await expect(main.getByText("Invented for tests: evidence of mice.")).toBeVisible();
  await expect(main.getByText("31 pts")).toBeVisible();
  // The building is one card right under the address, above the lede, so a reader who wanted the
  // building (a landmark's name typed, a business inside it opened) finds it first.
  const building = main.getByRole("link", { name: /^Open the building/ });
  await expect(building).toHaveCount(1);
  await expect(building).toHaveAttribute("href", "/b/1009720001");
  await expect(building).toContainText("311, violations, owner");
  const [card, lede] = await Promise.all([building.boundingBox(), main.getByText(/Its posted grade is A/).boundingBox()]);
  expect(card?.y ?? Infinity).toBeLessThan(lede?.y ?? 0);
  // The city's own record sits beside the building link, and the CAMIS opens it too.
  const record = main.getByRole("link", { name: "City inspection record ↗" });
  await expect(record).toHaveAttribute("href", /ABCEatsRestaurants\/#!\/Search\/90000001$/);
  await expect(record).toHaveAttribute("target", "_blank");
  await expect(page.getByRole("link", { name: "90000001" })).toHaveAttribute("href", /Search\/90000001$/);
  await expect(page.getByRole("link", { name: /DOHMH restaurant inspection results/ })).toHaveAttribute(
    "href",
    "https://data.cityofnewyork.us/d/43nn-pn8j",
  );
  await main.getByRole("link", { name: /Ovals Fixture Bagels Corp/ }).click();
  await expect(page).toHaveURL(/\/biz\/BA-9000001-2024$/);
  await expect(page.getByRole("main").getByText("Invented for tests: overcharge")).toBeVisible();
  await expect(page.getByRole("main").getByText("Tobacco Retail Dealer").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "City license record ↗" })).toHaveAttribute(
    "href",
    /\/resource\/w7w3-xahh\.json\?business_unique_id=BA-9000001-2024$/,
  );
  expect(errors).toEqual([]);
});

test("a restaurant DOHMH closed says so", async ({ page }) => {
  await open(page, "/biz/90000002");
  const main = page.getByRole("main");
  // The closure shows twice: in the Serious findings box at the top, and in the inspection history.
  const findings = main.getByRole("region", { name: "Serious findings" });
  await expect(findings.getByText(/Closed by the Health Department on/)).toBeVisible();
  await expect(main.getByText(/Closed by the Health Department on/)).toHaveCount(2);
});

test("an unknown business id is a clear miss", async ({ page }) => {
  await open(page, "/biz/12345678");
  await expect(page.getByText("No business with this id")).toBeVisible();
});

test("a question around a business name in the main bar opens the business (QA-41)", async ({ page }) => {
  await open(page, "/?explore=1");
  const box = commandLine(page);
  await box.click();
  await box.fill("is ovals fixture bagels clean");
  await box.press("Enter");
  await expect(page).toHaveURL(/\/biz\/90000001$/);
});

test("a restaurant question on the home page opens the business, not a citywide map (QA-102)", async ({ page }) => {
  await open(page, "/");
  const guide = page.getByRole("region", { name: "Start here" });
  await guide.getByLabel("Type an address, a place or a question").fill("is Ovals Fixture Bagels clean");
  await guide.getByRole("button", { name: /Get the answer/ }).click();
  await expect(page).toHaveURL(/\/biz\/90000001$/);
});

test("a business name typed in the home page's box lists it there; Enter opens its page", async ({ page }) => {
  const errors = await open(page, "/");
  const guide = page.getByRole("region", { name: "Start here" });
  const box = guide.getByLabel("Type an address, a place or a question");
  await box.click();
  await box.pressSequentially("fixture bag");
  const option = page.getByRole("option", { name: /Oval's Fixture Bagels/ });
  await expect(option).toBeVisible();
  // The list sits under the box being typed in, not under the hidden command line.
  const [list, field] = await Promise.all([option.boundingBox(), box.boundingBox()]);
  expect(list!.y).toBeGreaterThan(field!.y);
  await expect(option).toHaveAttribute("aria-selected", "true");
  await box.press("Enter");
  await expect(page).toHaveURL(/\/biz\/90000001$/);
  expect(errors).toEqual([]);
});

test("a neighborhood typed alone opens the neighborhood, not a business named after it (QA-131)", async ({ page }) => {
  await open(page, "/?explore=1");
  const box = commandLine(page);
  await box.click();
  await box.fill("Bushwick");
  const option = page.getByRole("option", { name: /Bushwick Fixture Hotel/ });
  await expect(option).toBeVisible();
  // Listed, but not chosen ahead: the place is, at the top of the list (places rank above businesses).
  await expect(option).toHaveAttribute("aria-selected", "false");
  await expect(page.getByRole("option", { name: /^Bushwick Neighborhood/ })).toHaveAttribute("aria-selected", "true");
  await box.press("Enter");
  await expect(page).not.toHaveURL(/\/biz\//);
  await expect(page).toHaveURL(/BK|bushwick|Bushwick/i);
});

test("a building page lists the businesses on its lot, each opening its own page", async ({ page }) => {
  const errors = await open(page, "/b/1009720001");
  const square = page.getByRole("button", { name: /Businesses/ });
  await expect(square).toBeVisible();
  await square.click();
  const list = page.getByRole("region", { name: "Businesses here" });
  await expect(list.getByRole("link", { name: /Oval's Fixture Bagels/ })).toContainText("Grade A");
  await expect(list.getByRole("link", { name: /Fixture Dumpling House/ })).toContainText("Closed by health inspectors");
  // The same shop's DCWP license is the restaurant already listed, so it isn't listed twice.
  await expect(list.getByRole("link", { name: /Ovals Fixture Bagels Corp/ })).toHaveCount(0);
  await list.getByRole("link", { name: /Oval's Fixture Bagels/ }).click();
  await expect(page).toHaveURL(/\/biz\/90000001$/);
  expect(errors).toEqual([]);
});

test("on a phone, the building card is a full-width tap under the address", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "/biz/90000001");
  const building = page.getByRole("main").getByRole("link", { name: /^Open the building/ });
  const box = await building.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(box?.width ?? 0).toBeGreaterThan(390 - 2 * 16 - 2);
  expect((box?.y ?? Infinity) + (box?.height ?? 0)).toBeLessThan(844);
  await building.click();
  await expect(page).toHaveURL(/\/b\/1009720001$/);
});
