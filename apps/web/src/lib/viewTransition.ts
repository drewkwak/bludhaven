// A short crossfade between two states of the whole screen, drawn by the browser's View Transitions
// API: one page opened in place giving way to the next, and the theme switch. It is the only motion
// for these two changes. On a new page the page's body (its <main>) also rises a few px as it fades
// in while the top bar stays put, so the change reads as a new page arriving, not a flicker.
//
// Where it is skipped the change happens at once, as before: browsers without the API, reduced
// motion, a hidden tab, the browser's own back/forward swipe (which already animates), and changes
// that keep the same page (the map moving, a layer on, a tab picked: those have motion of their own).
// The timing lives in app.css (::view-transition-*), read from the motion tokens. Only pages opened
// in place fade; a full document load doesn't (see app.css).

/** The kinds of change that fade; app.css may time them apart (`html[data-vt=…]`). */
export type FadeKind = "page" | "theme";

const REDUCED = "(prefers-reduced-motion: reduce)";

/** Whether this browser, now, should fade: the API is there, motion is welcome and the page is on screen. */
export function canFade(): boolean {
  if (typeof document === "undefined") return false;
  if (!("startViewTransition" in document) || typeof document.startViewTransition !== "function") return false;
  if (document.visibilityState !== "visible") return false;
  return !(typeof matchMedia === "function" && matchMedia(REDUCED).matches);
}

/**
 * Runs `update` (which must change the DOM before it returns or resolves) inside a view transition,
 * or at once where none applies. Resolves when the update has run.
 */
export function fade(kind: FadeKind, update: () => void | Promise<void>): Promise<void> {
  if (!canFade()) return Promise.resolve(update());
  const root = document.documentElement;
  root.dataset.vt = kind;
  // The new page's body gets its own picture, named only once the update has drawn it, so it enters
  // on its own (app.css ::view-transition-new(bh-page)) while the old page fades out with the rest.
  let body: HTMLElement | null = null;
  const vt = document.startViewTransition(async () => {
    await update();
    if (kind !== "page") return;
    body = document.querySelector("main");
    body?.style.setProperty("view-transition-name", "bh-page");
  });
  const done = () => {
    body?.style.removeProperty("view-transition-name");
    if (root.dataset.vt === kind) delete root.dataset.vt;
  };
  // A transition cut short by the next one (a quick Back, a second press) rejects `ready`; the
  // update still runs, so that is not an error.
  vt.ready.catch(() => {});
  vt.finished.then(done, done);
  return vt.updateCallbackDone;
}

/** Whether a route change moves to another page (a new path), the only route change that fades. */
export const isNewPage = (from: string | undefined, to: string): boolean => from !== undefined && from !== to;

/** What the router offers for this: where it is, where it is going, and its view-transition hook. */
export interface FadingRouter {
  latestLocation: { pathname: string };
  state: { resolvedLocation?: { pathname: string } };
  startViewTransition: (fn: () => Promise<void>) => unknown;
}

/**
 * Makes the router fade between pages. The router calls its startViewTransition hook once a page's
 * data is in hand, around the render that swaps it in, so the fade never holds a page that is still
 * loading. This replaces the router's own use of the hook (its `defaultViewTransition`), which can't
 * tell a new page from a change of the same page's address on browsers without transition types.
 */
export function fadeBetweenPages(router: FadingRouter): void {
  if (typeof window === "undefined") return;
  // Back and forward by a swipe (Safari, Chrome on Android) already slide the page: no second fade.
  let swiped = false;
  addEventListener(
    "popstate",
    (e) => {
      swiped = "hasUAVisualTransition" in e && e.hasUAVisualTransition === true;
    },
    { capture: true },
  );
  router.startViewTransition = (fn) => {
    const ua = swiped;
    swiped = false;
    if (ua || !isNewPage(router.state.resolvedLocation?.pathname, router.latestLocation.pathname)) return fn();
    return fade("page", fn);
  };
}
