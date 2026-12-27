// The weekly letter's signup (features/letter). Guards: the story's own policy (STORY_POLICY) lets
// the inline form post to the shared list, and /stories shows its form where mail is on.
import { expect, test } from "@playwright/test";

test("a story's signup posts to the list and says to check the inbox", async ({ page }) => {
  await page.goto("/s/no-heat-complaints-record-winter");
  const box = page.locator("[data-letter]");
  await expect(box).toBeVisible();
  // The form treats a fill under 1.5 s as a script's.
  await page.waitForTimeout(1600);
  await box.locator("input[type=email]").fill("reader@example.org");
  const sent = page.waitForResponse((r) => r.url().endsWith("/api/v1/mail"));
  await box.locator("button").click();
  expect((await sent).status()).toBe(200);
  await expect(box).toContainText("Check your inbox");
});

test("an address whose domain takes no mail is refused, and the form says why", async ({ page }) => {
  await page.goto("/s/no-heat-complaints-record-winter");
  const box = page.locator("[data-letter]");
  await page.waitForTimeout(1600);
  await box.locator("input[type=email]").fill("a@b.co");
  await box.locator("button").click();
  await expect(box).toContainText("That domain doesn’t receive email");
  await expect(box.locator("button")).toBeEnabled();
});

test("/stories offers the letter, and says so once confirmed", async ({ page }) => {
  await page.goto("/stories");
  await expect(page.getByRole("button", { name: "Get them weekly" })).toBeVisible();
  await page.goto("/stories?mail=letter");
  await expect(page.getByRole("status")).toContainText("You’re subscribed");
});
