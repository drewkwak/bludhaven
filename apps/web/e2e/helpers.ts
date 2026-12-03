import { expect, type Page, type Request } from "@playwright/test";

/** The fixture's data was published on Nov 28, 2026; "latest full year" and similar read the clock. */
export const NOW = new Date("2026-11-29T12:00:00-05:00");

/** The site's live routes (/live/trafficcams, /live/subway) reach NYC DOT and the MTA from the
 * preview server. A test never does: they answer "unavailable" here, so a slow feed can't hold
 * networkidle open (a building page timed out twice in CI on Nov 30). A context route, so a test's
 * own page.route for a live path (traffic.e2e) still wins. */
export async function offline(page: Page) {
  await page.context().route(/\/live\//, (r) => r.fulfill({ status: 503, body: "" }));
}

/** Requests in flight per page, counted from before the first navigation (see quiet()). */
const inflight = new WeakMap<Page, Set<Request>>();

/** A Web Worker's own script (assets/worker-*.js). When the page terminates a worker while its script
 * is still loading, Playwright never sees that request finish, so networkidle never comes: the 3D
 * building's worker did this on a phone-width building page and timed out shard 4 in CI (Nov 30,
 * traced from run 46412658418). Its later loads of the same script are still counted. */
const workerScript = (r: Request) => /\/assets\/worker-[\w-]+\.js$/.test(new URL(r.url()).pathname);

function track(page: Page) {
  if (inflight.has(page)) return;
  const live = new Set<Request>();
  inflight.set(page, live);
  page.on("request", (r) => live.add(r));
  page.on("requestfinished", (r) => live.delete(r));
  page.on("requestfailed", (r) => live.delete(r));
}

/** Like networkidle (nothing in flight for 500 ms), except that a worker script left pending for over
 * a second by a terminated worker doesn't count. Falls back to networkidle on an untracked page. */
export async function quiet(page: Page) {
  const live = inflight.get(page);
  if (!live) return page.waitForLoadState("networkidle");
  await page.waitForLoadState("load");
  const since = new Map<Request, number>();
  let calm = 0;
  for (;;) {
    const now = Date.now();
    const busy = [...live].filter((r) => {
      if (!workerScript(r)) return true;
      if (!since.has(r)) since.set(r, now);
      return now - since.get(r)! < 1000;
    });
    calm = busy.length ? 0 : calm + 100;
    if (calm >= 500) return;
    await page.waitForTimeout(100);
  }
}

/** Loads a page at a fixed time and waits until no request is in flight. Returns uncaught errors. */
export async function open(page: Page, path: string) {
  await offline(page);
  track(page);
  await page.clock.setFixedTime(NOW);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  // A request the last page left open (an answer still streaming when the test moves on) is cut off by
  // this navigation, and Playwright doesn't always report it finished or failed. Count from here on.
  inflight.get(page)?.clear();
  await page.goto(path);
  await quiet(page);
  return errors;
}

/** The live map is up and its tiles and cubes have loaded. The landing shows a server-drawn picture
 * first and starts the map on intent (or when the page is quiet), so this points at the map. */
export async function mapReady(page: Page) {
  const stage = page.getByRole("application", { name: /^Map of New York City/ });
  await stage.hover();
  // MapLibre builds its canvas and first frame in one long task. On a CI runner drawing WebGL in
  // software beside a second browser, that task has outlasted the 15-second default (the canvas was
  // there in the trace's final snapshot, the page blocked until then), so the map gets 30 seconds.
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible({ timeout: 30_000 });
  await quiet(page);
}

export const commandLine = (page: Page) => page.getByRole("combobox", { name: "Ask about any place or dataset" });

/** The Answer card opens once the search has read the question and handed it to Ask. That reading
 * loads parts of the app on first use, and on a busy CI runner (software WebGL drawing the map on
 * the same cores) it has taken over 15 seconds; the card did open, just late. */
export async function answerOpens(page: Page) {
  await expect(page.getByRole("region", { name: "Answer" })).toBeVisible({ timeout: 30_000 });
}

/** Masks for text that changes from run to run (the times casefile steps were taken). */
export const volatile = (page: Page) => [page.getByRole("navigation", { name: "Layers" })];

/** Opens one group of a building page (Building, Rent, Street · block…): the page shows one at a time. */
export async function openGroup(page: Page, name: string) {
  await page.getByRole("tab", { name, exact: true }).click();
}
