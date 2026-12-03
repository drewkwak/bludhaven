// No page logs a browser error: Lighthouse marks any console error against Best Practices, and an
// error a person never sees is usually a broken request or a crash behind a section. Home, a
// building, a neighborhood and the map with its overlays, on a laptop and on a phone, loaded, with
// the map started and the page scrolled.
import { expect, test, type Page } from "@playwright/test";
import { LOT } from "./fixture/lot";
import { open } from "./helpers";

const PAGES: [string, string][] = [
  ["home", "/"],
  ["a building", `/b/${LOT.bbl}`],
  ["a neighborhood", "/n/BK0302"],
  ["the map with street cleaning, the subway and traffic cameras", "/?layers=asp,subwaymap,trafficcams,boro"],
];

/**
 * Console errors from here on, except two kinds this fixture causes on purpose: the live feeds,
 * answered with 503 (helpers.offline), and published files left out of the fixture's cut of the
 * data (a missing /pub/ file is a 404 here, not on the site; scripts/perf/audit.ts checks the site).
 */
function errorsOn(page: Page) {
  const out: string[] = [];
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const at = m.location().url ?? "";
    if (/\/live\//.test(at) || /\/live\//.test(m.text())) return;
    if (/status of 404/.test(m.text()) && /\/pub\//.test(at)) return;
    out.push(`${m.text().slice(0, 300)}${at ? ` (${at})` : ""}`);
  });
  return out;
}

async function visit(page: Page, path: string, touch: boolean) {
  const errors = errorsOn(page);
  const thrown = await open(page, path);
  // Reach for the map where it takes input (beside the first-run guide it is a picture, inert).
  const stage = page.locator('[role="application"]:not([inert])').first();
  if (await stage.isVisible().catch(() => false)) {
    const box = (await stage.boundingBox())!;
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    if (touch) await page.touchscreen.tap(at.x, at.y);
    else await page.mouse.move(at.x, at.y);
    await page.waitForTimeout(1500);
  }
  await page.mouse.wheel(0, 2000);
  await page.waitForTimeout(500);
  return [...thrown.map((e) => `uncaught: ${e}`), ...errors];
}

/**
 * The server renders in UTC and a visitor's browser in their own zone, so a date or time formatted
 * without a fixed zone hydrates to different text (React error #418), as it did for New York visitors
 * in the evening. A timestamp before 10:00 UTC falls on another day at UTC-11, and one from 10:00 on
 * falls on another day at UTC+14, so between them every timestamp is caught.
 */
const ZONES = ["Pacific/Kiritimati", "Pacific/Pago_Pago"];

for (const timezoneId of ZONES)
  test.describe(`no console errors on a laptop at ${timezoneId}`, () => {
    test.use({ timezoneId });
    for (const [name, path] of PAGES)
      test(name, async ({ page }) => {
        expect(await visit(page, path, false)).toEqual([]);
      });
  });

test.describe("no console errors on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test.use({ timezoneId: ZONES[1] });
  for (const [name, path] of PAGES)
    test(name, async ({ page }) => {
      expect(await visit(page, path, true)).toEqual([]);
    });
});
