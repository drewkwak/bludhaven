import { expect, type Page, type Request } from "@playwright/test";

/** The fixture's data was published on Nov 28, 2026; "latest full year" and similar read the clock. */
export const NOW = new Date("2026-11-29T12:00:00-05:00");

/** The site's live routes (/live/trafficcams, /live/subway) reach NYC DOT and the MTA from the
 * preview server. A test never does: they answer "unavailable" here, so a slow feed can't hold
 * networkidle open (a building page timed out twice in CI on Nov 30). A context route, so a test's
 * own page.route for a live path (traffic.e2e) still wins. The same holds for the city's geocoder. */
export async function offline(page: Page) {
  await page.context().route(/\/live\//, (r) => r.fulfill({ status: 503, body: "" }));
  // The city's geocoder (GeoSearch) is called from the browser. A test never reaches it: its answers
  // and its speed change from run to run (a slow spell left questions on "Asking…" past the test's
  // timeout). A search the tests rely on gets the city's recorded answer (GEOCODER); any other fails
  // at once, and the app answers from its own address index, as it does whenever the geocoder is down.
  await page.context().route(/^https:\/\/geosearch\.planninglabs\.nyc\//, (r) => {
    const text = new URL(r.request().url()).searchParams.get("text")?.toLowerCase() ?? "";
    const known = GEOCODER[text];
    if (!known) return r.abort("internetdisconnected");
    return r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ type: "FeatureCollection", features: known }) });
  });
}

/** The city geocoder's first answer (trimmed to the fields the app reads), recorded Dec 3, 2026, for a search a test relies on. */
const GEOCODER: Record<string, object[]> = {
  "1 city point": [
    {
      type: "Feature",
      geometry: { type: "Point", coordinates: [-73.982967, 40.691793] },
      properties: {
        name: "1 CITY POINT", housenumber: "1", street: "CITY POINT", postalcode: "11201", borough: "Brooklyn", layer: "venue",
        label: "1 CITY POINT, Brooklyn, NY, USA", addendum: { pad: { bbl: "3001497502", bin: "3396962" } },
      },
    },
  ],
};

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
/** The app has taken over the server-drawn page. Its scripts start after the first paint (lib/paintFirst),
 * so a test that moves the mouse or types before this reaches a page that isn't listening yet. */
export async function hydrated(page: Page) {
  await page.waitForFunction(() => !("$_TSR" in self), null, { timeout: 30_000 });
}

export async function quiet(page: Page) {
  await hydrated(page);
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
  await hydrated(page);
  await stage.hover();
  // MapLibre builds its canvas and first frame in one long task. On a CI runner drawing WebGL in
  // software beside a second browser, that task has outlasted the 15-second default (the canvas was
  // there in the trace's final snapshot, the page blocked until then), so the map gets 30 seconds.
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible({ timeout: 30_000 });
  await quiet(page);
}

export const commandLine = (page: Page) => page.getByRole("combobox", { name: "Search an address, a place or a question" });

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
