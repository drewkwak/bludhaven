import { expect, test } from "@playwright/test";
import { commandLine, mapReady, open } from "./helpers";

// A chain of follow-ups typed in the search bar, the one box: "rats in bed stuy", then "what about
// Bushwick?", then "at night?", each read with the answer before without losing it.
test("a follow-up typed in the search bar keeps the question before it", async ({ page }) => {
  await open(page, "/?explore=1");
  await mapReady(page);
  await commandLine(page).fill("rats in bed stuy");
  await commandLine(page).press("Enter");
  await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("rats in bed stuy");
  // There is one box to type in.
  await expect(page.getByRole("form", { name: "Ask a follow-up" })).toHaveCount(0);
  await commandLine(page).fill("what about Bushwick?");
  await commandLine(page).press("Enter");
  await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("rats in Bushwick");
  const before = page.getByRole("list", { name: "Asked before" });
  await expect(before).toContainText("rats in bed stuy");
  await commandLine(page).fill("at night?");
  await commandLine(page).press("Enter");
  await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("rats in Bushwick, at night");
  // The last question shows as typed; the ones before it fold to one line, so the answer stays first.
  await expect(before).toContainText("what about Bushwick?");
  await expect(commandLine(page)).toHaveValue("at night?");
  await page.getByText("1 earlier question").click();
  // An earlier question opens again, and the thread after it goes.
  await page.getByRole("list", { name: "Asked earlier" }).getByRole("button", { name: /rats in bed stuy/ }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("rats in bed stuy");
  await expect(page.getByRole("list", { name: "Asked before" })).toHaveCount(0);
});

test("a question that stands alone starts a new thread", async ({ page }) => {
  await open(page, "/?explore=1");
  await mapReady(page);
  await commandLine(page).fill("rats in bed stuy");
  await commandLine(page).press("Enter");
  await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("rats in bed stuy");
  await commandLine(page).fill("what about Bushwick?");
  await commandLine(page).press("Enter");
  await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("rats in Bushwick");
  await expect(page.getByRole("list", { name: "Asked before" })).toBeVisible();
  await commandLine(page).fill("noise in astoria");
  await commandLine(page).press("Enter");
  await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("noise in astoria");
  await expect(page.getByRole("list", { name: "Asked before" })).toHaveCount(0);
});

test.describe("phone, 390 px", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("the earlier question takes one line", async ({ page }) => {
    // QA-86: on a phone the sheet opens half up, and its first lines must be the answer.
    await open(page, "/?explore=1");
    await commandLine(page).fill("rats in bed stuy");
    await commandLine(page).press("Enter");
    await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("rats in bed stuy");
    await commandLine(page).fill("what about Bushwick?");
    await commandLine(page).press("Enter");
    await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("rats in Bushwick");
    const before = page.getByRole("list", { name: "Asked before" });
    await expect(before).toBeVisible();
    expect((await before.boundingBox())!.height).toBeLessThan(80);
  });
});

test("while a dataset's counts load, the panel and key wait for it instead of showing rent (QA round 55b)", async ({ page }) => {
  await open(page, "/?explore=1");
  // Hold the 311 files back, so the wait is long enough to see.
  let held = 0;
  await page.route(/\/pub\/(manifests|cubes)\/311x\//, async (route) => {
    held += 1;
    await new Promise((done) => setTimeout(done, 2500));
    await route.continue();
  });
  await commandLine(page).fill("noise in astoria");
  await commandLine(page).press("Enter");
  await expect.poll(() => new URL(page.url()).searchParams.get("layers")).toMatch(/^311x/);
  const legend = page.getByRole("region", { name: "Legend and timeline" });
  await expect(legend).toContainText("Loading the counts");
  const panel = page.getByRole("complementary", { name: "Dossier" });
  await expect(panel).not.toContainText(/Rent in Astoria|median gross rent/i);
  await expect(legend).not.toContainText(/median rent|rent change/i);
  // Then the answer arrives, and the wait is over.
  // The 2.5-second hold, then the counts drawn on a map rendered in software on a busy CI runner.
  await expect(legend).not.toContainText("Loading the counts", { timeout: 30_000 });
  expect(held).toBeGreaterThan(0);
});

test("a place link under the wrong kind or level opens that place, and an unknown code says so instead of loading forever", async ({ page }) => {
  // A neighborhood code filed as a tract, over a dataset drawn at another level.
  await open(page, "/?sel=tract:BK0401&layers=311x,boro&cat=noise");
  await expect.poll(() => new URL(page.url()).searchParams.get("sel")).toBe("nta:BK0401");
  const panel = page.getByRole("complementary", { name: "Dossier" });
  await expect(panel).toContainText("Bushwick", { timeout: 15_000 });
  await expect(panel.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });
  // A tract the data doesn't hold: a message, never a skeleton that stays.
  await open(page, "/?sel=tract:36005999999");
  await expect(panel.getByRole("status")).toContainText("No place in the data has the code 36005999999", { timeout: 15_000 });
  await expect(panel.locator('[aria-busy="true"]')).toHaveCount(0);
});

test.describe("sharing, phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("nothing reaches the clipboard unless Share is tapped, and a phone's Share opens the share sheet", async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __clip: string[]; __shared: string[] };
      w.__clip = [];
      w.__shared = [];
      const write = (t: string) => (w.__clip.push(t), Promise.resolve());
      Object.defineProperty(navigator, "clipboard", { value: { writeText: write, write }, configurable: true });
      Object.defineProperty(navigator, "share", { value: (d: { url: string }) => (w.__shared.push(d.url), Promise.resolve()), configurable: true });
    });
    await open(page, "/");
    const box = page.getByRole("searchbox", { name: "Type an address, a place or a question" });
    await box.fill("noise in astoria");
    await box.press("Enter");
    await expect.poll(() => new URL(page.url()).searchParams.get("layers")).toMatch(/^311x/);
    const sheet = page.getByRole("complementary", { name: "Dossier" });
    await sheet.getByRole("button", { name: "Expand", exact: true }).tap();
    await sheet.getByRole("button", { name: "Collapse", exact: true }).tap();
    const read = () => page.evaluate(() => {
      const w = window as unknown as { __clip: string[]; __shared: string[] };
      return { __clip: w.__clip, __shared: w.__shared };
    });
    expect((await read()).__clip).toEqual([]);
    // A page-made click is not a reader's tap.
    await sheet.getByRole("button", { name: "Share", exact: true }).evaluate((b: HTMLElement) => b.click());
    expect(await read()).toEqual({ __clip: [], __shared: [] });
    await sheet.getByRole("button", { name: "Share", exact: true }).tap();
    await expect.poll(async () => (await read()).__shared.length).toBe(1);
    expect((await read()).__clip).toEqual([]);
  });
});
