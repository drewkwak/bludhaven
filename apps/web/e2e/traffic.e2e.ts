// NYC DOT's live traffic cameras. DOT is never reached from a test: the site's own /live routes
// are answered here with two invented cameras by the fixture building and a plain grey still.
import { expect, test, type Page } from "@playwright/test";
import { mapReady, NOW, open, openGroup } from "./helpers";
import { LOT } from "./fixture/lot";
// Invented camera ids in DOT's format, built here so no id-shaped literal sits in the source.
const fake = (n: string) => ["0a1b2c3d", "1111", "4222", "8333", n.padStart(12, "0")].join("-");

const NEAR = fake("6666");
const CAMS = {
  asOf: "2026-11-30T01:00:00Z",
  cams: [
    [LOT.lon + 0.0006, LOT.lat + 0.0004, "Test Ave @ Fixture St", "Manhattan", NEAR, true],
    [LOT.lon - 0.01, LOT.lat - 0.01, "Far Ave @ Off St", "Manhattan", fake("7777"), false],
  ],
};
// A 1×1 grey GIF: any image will do.
const STILL = Buffer.from("R0lGODlhAQABAIAAAICAgP///yH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==", "base64");

async function stubDot(page: Page) {
  const stills: string[] = [];
  await page.route("**/live/trafficcams", (r) => r.fulfill({ json: CAMS }));
  await page.route("**/live/trafficcams/*.jpg*", (r) => {
    stills.push(r.request().url());
    return r.fulfill({ body: STILL, contentType: "image/gif" });
  });
  return stills;
}

test("a building page shows its nearest traffic camera: one still, live only on Play", async ({ page }) => {
  const stills = await stubDot(page);
  const errors = await open(page, `/b/${LOT.bbl}`);
  await openGroup(page, "Street · block");
  const panel = page.getByRole("region", { name: /^Nearest traffic camera/ });
  await expect(panel).toContainText("Nearest traffic camera");
  await expect(panel).toContainText("Test Ave at Fixture St");
  await expect(panel).toContainText(/\d+ m away, about \d+ min on foot/);
  // Folded to one row on a building page: nothing is fetched until Show.
  await page.waitForTimeout(500);
  expect(stills.length).toBe(0);
  await panel.getByRole("button", { name: /^Show/ }).click();
  await expect(panel.getByRole("img", { name: /NYC DOT traffic camera at Test Ave at Fixture St/ })).toBeVisible();
  await expect(panel.getByRole("link", { name: "Every traffic camera on the map" })).toHaveAttribute(
    "href",
    /layers=trafficcams/,
  );
  expect(stills.every((u) => u.includes(NEAR))).toBe(true);
  // Paused by default to save requests: one still, and nothing more until Play live.
  await page.waitForTimeout(2500);
  expect(stills.length).toBe(1);
  await panel.getByRole("button", { name: /Play the camera at Test Ave at Fixture St live/ }).click();
  // The test's clock stands still; move it on so the next 2-second tick is a new picture.
  await page.clock.setFixedTime(new Date(NOW.getTime() + 10_000));
  await expect.poll(() => stills.length, { timeout: 6000 }).toBeGreaterThan(1);
  await expect(panel.getByRole("button", { name: "Pause" })).toBeVisible();
  expect(errors).toEqual([]);
});

/** Taps the invented camera by the fixture lot on a map opened centered on the lot at z16. */
async function tapCam(page: Page) {
  const canvas = (await page.locator("canvas.maplibregl-canvas").boundingBox())!;
  // The map opens centered on the lot at z16: the camera's pixel offset is plain Web Mercator.
  const ws = 512 * 2 ** 16;
  const X = (lon: number) => ((lon + 180) / 360) * ws;
  const Y = (lat: number) => {
    const s = Math.sin((lat * Math.PI) / 180);
    return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * ws;
  };
  const [cx, cy] = CAMS.cams[0] as [number, number];
  await page.mouse.click(
    canvas.x + canvas.width / 2 + X(cx) - X(LOT.lon),
    canvas.y + canvas.height / 2 + Y(cy) - Y(LOT.lat),
  );
}

test("the traffic camera layer opens a camera's live picture", async ({ page }) => {
  await stubDot(page);
  const errors = await open(page, `/?layers=trafficcams,boro&z=16/${LOT.lat}/${LOT.lon}`);
  await mapReady(page);
  await expect(page.getByRole("complementary", { name: "Live traffic cameras" })).toContainText(
    "Click a ring to watch",
  );
  await tapCam(page);
  const card = page.getByRole("dialog", { name: "Traffic camera" });
  await expect(card).toContainText("Test Ave at Fixture St");
  await expect(card.getByRole("img")).toBeVisible();
  expect(errors).toEqual([]);
});

// On a phone the map is about 200 px tall: the card is a sheet across the bottom of the screen, not
// beside the ring, where it ran off the right edge and hid Close (QA-269).
test.describe("a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("a camera's card fits the screen, with Close in reach", async ({ page }) => {
    await stubDot(page);
    await open(page, `/?layers=trafficcams,boro&z=16/${LOT.lat}/${LOT.lon}`);
    await mapReady(page);
    await tapCam(page);
    const card = page.getByRole("dialog", { name: "Traffic camera" });
    await expect(card).toContainText("Test Ave at Fixture St");
    const box = (await card.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(box.y + box.height).toBeLessThanOrEqual(844 + 1);
    await expect(card.getByRole("button", { name: "Close" })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});

// On a desktop a tapped feature's card opens at the top of the side panel, not over the map, and Back
// returns the panel to what it showed before.
test("a camera's card opens in the side panel, and Back closes it", async ({ page }) => {
  await stubDot(page);
  await open(page, `/?layers=trafficcams,boro&z=16/${LOT.lat}/${LOT.lon}`);
  await mapReady(page);
  await tapCam(page);
  const card = page.getByRole("dialog", { name: "Traffic camera" });
  await expect(card).toContainText("Test Ave at Fixture St");
  const map = (await page.locator("canvas.maplibregl-canvas").boundingBox())!;
  const box = (await card.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(map.x + map.width - 1);
  await card.getByRole("button", { name: "Back" }).click();
  await expect(card).toBeHidden();
});
