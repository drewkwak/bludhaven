// The first things a new visitor types: the examples under the command line, an address inside a
// sentence, Enter before the suggestions arrive, and a ZIP code alone.
import { expect, test } from "@playwright/test";
import { commandLine, open } from "./helpers";

test("the empty command line shows working examples, each saying what it opens", async ({ page }) => {
  await open(page, "/");
  await commandLine(page).focus();
  const list = page.getByRole("listbox", { name: "Examples" });
  await expect(list).toBeVisible();
  await expect(list.getByRole("option")).toHaveCount(7);
  await expect(page.getByRole("link", { name: "Compare two homes" })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("examples.png") });
  await page.keyboard.press("Escape");
  await expect(list).toBeHidden();
  await commandLine(page).fill("r");
  await commandLine(page).fill("");
  await expect(list).toBeHidden();
});

test("an example runs on Enter", async ({ page }) => {
  await open(page, "/");
  await commandLine(page).focus();
  // "11216" is the fourth example.
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/z\/11216$/);
});

test("a ZIP code alone opens its page", async ({ page }) => {
  await open(page, "/");
  await commandLine(page).fill("11216");
  await commandLine(page).press("Enter");
  await expect(page).toHaveURL(/\/z\/11216$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("ZIP 11216");
});

test("an address inside a question opens its building", async ({ page }) => {
  await open(page, "/");
  await commandLine(page).fill("is 475 Tompkins Ave a good building to rent in?");
  await commandLine(page).press("Enter");
  // A judgment question answers with a verdict first (QA-74), then the evidence and the building's page.
  const verdict = page.getByRole("region", { name: "Is it a good building to rent in" });
  await expect(verdict.getByRole("heading", { level: 2 })).toHaveText(/^(Mostly yes|Mixed|Think twice|Hard to say): /, { timeout: 30_000 });
  await expect(verdict.getByRole("heading", { level: 2 })).not.toContainText(/NaN|undefined|HPD/);
  // The chips and the legend are about the building, not citywide rent (QA-86).
  const chips = page.getByRole("group", { name: "The question, as chips" });
  await expect(chips).toContainText("building records");
  await expect(chips).toContainText("475 Tompkins Ave, Brooklyn");
  await expect(chips).not.toContainText(/rent change|all five boroughs/);
  await expect(page.getByRole("region", { name: "Legend and timeline" })).toContainText("Verdict:");
  await verdict.getByRole("link", { name: /Every record for/ }).click();
  await expect(page).toHaveURL(/\/b\/3018520001/);
});

test("Enter on an address before the suggestions arrive still opens it", async ({ page }) => {
  await open(page, "/");
  await commandLine(page).fill("475 Tompkins Ave");
  await commandLine(page).press("Enter");
  await expect(page).toHaveURL(/\/b\/3018520001/);
});

test("a first visit says what this is and runs an example from the side panel; Hide keeps it away", async ({ page }) => {
  await open(page, "/");
  const intro = page.getByRole("region", { name: "New here" });
  await expect(intro).toContainText("Every public record about a New York City place");
  await page.screenshot({ path: "test-results/home-intro.png" });
  await intro.getByRole("button", { name: "rats in Bushwick" }).click();
  await expect(page.getByRole("combobox", { name: "Ask about any place or dataset" })).toHaveValue("rats in Bushwick");
  await expect(page).toHaveURL(/q=rats/);
  await open(page, "/");
  await page.getByRole("region", { name: "New here" }).getByRole("button", { name: "Hide" }).click();
  await expect(page.getByRole("region", { name: "New here" })).toBeHidden();
  await page.reload();
  await expect(page.getByRole("heading", { name: /What changed lately/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "New here" })).toBeHidden();
});

test("a returning visitor reaches their saved cases from the home page (QA-56)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("bh-saved", JSON.stringify([{ id: "c1", name: "Rats in Bushwick", at: Date.now(), steps: [] }])));
  await open(page, "/");
  await page.getByRole("button", { name: "Saved · 1" }).or(page.getByRole("link", { name: "Saved · 1" })).click();
  await expect(page.getByRole("tab", { name: "Saved" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("navigation", { name: "Casefile" })).toContainText("Rats in Bushwick");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("a building verdict opens the sheet on it, above the fold (QA-86)", async ({ page }) => {
    await open(page, "/");
    await commandLine(page).fill("is 475 Tompkins Ave a good building to rent in?");
    await commandLine(page).press("Enter");
    const h = page.getByRole("region", { name: "Is it a good building to rent in" }).getByRole("heading", { level: 2 });
    await expect(h).toHaveText(/^(Mostly yes|Mixed|Think twice|Hard to say): /, { timeout: 30_000 });
    await expect.poll(async () => (await h.boundingBox())?.y ?? 9999).toBeLessThan(400);
  });
});

test("a building page's question box asks about that building (QA-80)", async ({ page }) => {
  await open(page, "/b/3018520001");
  const box = page.getByRole("textbox", { name: /^Ask about / });
  await box.fill("How many evictions has this building had?");
  await box.press("Enter");
  await expect(page).toHaveURL(/e=lot%3A3018520001|e=lot:3018520001/, { timeout: 30_000 });
  await expect(page.getByText("Which building?")).toHaveCount(0);
});
