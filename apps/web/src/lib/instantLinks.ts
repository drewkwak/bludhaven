// Links between the app's pages are plain <a href>s, written once and read by crawlers and by
// people with JavaScript off. In the browser, this turns a click on one into a route change: the
// page swaps in place instead of reloading the document, the app's code and the map stay loaded,
// and the next page's data is fetched while the pointer rests on the link (or a finger lands on
// it), so most clicks open a page that is already there.
//
// Anything the router can't open the same way keeps the browser's own behavior: other sites, files
// and data under /api, /pub and the like, a section of the page already open (#…), a link in another
// language (the language is read from the URL at load), new-tab and download clicks, a click a
// component already handled, and links marked data-reload.
import { extractLocaleFromUrl, deLocalizeUrl, getLocale } from "../paraglide/runtime.js";
import { localHref } from "./i18n";
import { pageLoad } from "./pageLoad";

/** Paths the Worker serves as files or data, never as a page. */
const NOT_PAGES = /^\/(?:api|pub|og|tiles|assets|_serverFn)\/|^\/[^?#]*\.[a-z0-9]+$/i;

/** What a router needs to offer for this: matching a path, opening one, and fetching one early. */
export interface LinkRouter {
  getMatchedRoutes(pathname: string): readonly [unknown, unknown, { id: string } | undefined];
  navigate(o: { href: string; replace?: boolean }): Promise<unknown>;
  preloadRoute(o: { href: string }): Promise<unknown>;
}

/**
 * The in-app address for a link, or null when the browser should follow it itself.
 * `here` is the page's own URL; `href` the link's resolved href.
 */
export function routeHref(
  href: string,
  here: URL,
  router: Pick<LinkRouter, "getMatchedRoutes">,
  locale: string,
): string | null {
  let url: URL;
  try {
    url = new URL(href, here);
  } catch {
    return null;
  }
  if (url.origin !== here.origin || (url.protocol !== "http:" && url.protocol !== "https:")) return null;
  if (NOT_PAGES.test(url.pathname)) return null;
  // A section of the page already open: the browser scrolls to it (and the hash landing holds it).
  if (url.pathname === here.pathname && url.search === here.search && url.hash) return null;
  if ((extractLocaleFromUrl(url.href) ?? locale) !== locale) return null;
  const found = router.getMatchedRoutes(deLocalizeUrl(url).pathname)[2];
  if (!found || found.id === "__root__") return null;
  return url.pathname + url.search + url.hash;
}

const linkOf = (t: EventTarget | null): HTMLAnchorElement | null => {
  const a = t instanceof Element ? t.closest("a[href]") : null;
  if (!(a instanceof HTMLAnchorElement)) return null;
  if ((a.target && a.target !== "_self") || a.hasAttribute("download") || "reload" in a.dataset) return null;
  return a;
};

/** How long a pointer rests on a link before its page is fetched: a pass across a list fetches nothing. */
const HOVER_MS = 80;

/** The router the listeners were installed with, for pages opened from code (openPage). */
let active: LinkRouter | null = null;

/**
 * Opens an app page from code, the way its link would: in place when the router can open it, else
 * with a full load (lib/pageLoad). `path` is written without a language; the page's own is added.
 */
export function openPage(path: string, replace = false): void {
  const href = active ? routeHref(localHref(path), new URL(location.href), active, getLocale()) : null;
  if (!href || !active) {
    pageLoad(path, replace);
    return;
  }
  active.navigate({ href, replace }).catch(() => pageLoad(path, replace));
}

/** Pages fetched early in the last 30 s: the router keeps what it fetched for a short while, so a later intent refreshes it. */
const fetched = new Set<string>();
function early(router: LinkRouter, href: string | null): void {
  if (!href || fetched.has(href)) return;
  fetched.add(href);
  setTimeout(() => fetched.delete(href), 30_000);
  router.preloadRoute({ href }).catch(() => fetched.delete(href));
}

/**
 * Fetches an app page's code and data before it is opened from code (openPage), the way a link's
 * page is fetched while the pointer rests on it. Does nothing when the router can't open it in place.
 */
export function preloadPage(path: string): void {
  if (!active) return;
  early(active, routeHref(localHref(path), new URL(location.href), active, getLocale()));
}

/** Installs the click and intent listeners on the document; returns a function that removes them. */
export function instantLinks(router: LinkRouter): () => void {
  active = router;
  const here = () => new URL(location.href);
  const target = (t: EventTarget | null) => {
    const a = linkOf(t);
    return a ? routeHref(a.href, here(), router, getLocale()) : null;
  };
  const preload = (href: string | null) => early(router, href);

  let hover: ReturnType<typeof setTimeout> | undefined;
  const onOver = (e: Event) => {
    clearTimeout(hover);
    const href = target(e.target);
    if (href) hover = setTimeout(() => preload(href), HOVER_MS);
  };
  const onOut = () => clearTimeout(hover);
  // A finger on a link, or a key press about to follow one: no time to wait.
  const onIntent = (e: Event) => preload(target(e.target));

  const onClick = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const href = target(e.target);
    if (!href) return;
    e.preventDefault();
    // If the route change fails, the browser follows the link after all (in the page's language).
    router.navigate({ href }).catch(() => {
      const u = deLocalizeUrl(new URL(href, location.href));
      location.assign(localHref(u.pathname + u.search + u.hash));
    });
  };

  const opts = { passive: true, capture: true } as const;
  document.addEventListener("mouseover", onOver, opts);
  document.addEventListener("mouseout", onOut, opts);
  document.addEventListener("touchstart", onIntent, opts);
  document.addEventListener("focusin", onIntent, opts);
  // Bubble phase, so a component's own onClick runs first and can still take the click.
  document.addEventListener("click", onClick);
  return () => {
    if (active === router) active = null;
    clearTimeout(hover);
    document.removeEventListener("mouseover", onOver, opts);
    document.removeEventListener("mouseout", onOut, opts);
    document.removeEventListener("touchstart", onIntent, opts);
    document.removeEventListener("focusin", onIntent, opts);
    document.removeEventListener("click", onClick);
  };
}
