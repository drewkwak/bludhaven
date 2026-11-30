// A link to a section of a building page (a question's answer opens /b/{bbl}#stabilized) lands with
// the section's heading in view under the sticky top bar, and stays there while the page draws (QA-281).
import { expect, test } from "@playwright/test";

const LOT = "/b/1009720001";

test("a phone lands on the linked section, heading clear of the top bar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${LOT}#rent`);
  const h = page.locator("h2#rent");
  await expect(h).toBeVisible();
  await expect.poll(async () => (await h.boundingBox())?.y ?? -1).toBeGreaterThanOrEqual(62);
  expect((await h.boundingBox())!.y).toBeLessThan(160);
});

test("the section stays in view when the page above it changes height", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${LOT}#rent`);
  const h = page.locator("h2#rent");
  await expect(h).toBeVisible();
  const y0 = (await h.boundingBox())!.y;
  // As a re-render that replaces the page above would: the browser's own scroll anchoring is off.
  await page.evaluate(() => {
    const card = document.getElementById("card")!;
    let e: HTMLElement | null = card;
    while (e && getComputedStyle(e).overflowY !== "auto") e = e.parentElement;
    if (e) e.style.overflowAnchor = "none";
    const d = document.createElement("div");
    d.style.height = "600px";
    card.parentElement!.insertBefore(d, card);
  });
  await expect.poll(async () => Math.round((await h.boundingBox())!.y)).toBe(Math.round(y0));
});
