import { createRouter, type AnyRouter } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { routeTree } from "./routeTree.gen";
import { deLocalizeUrl, localizeUrl } from "./paraglide/runtime.js";
import { fadeBetweenPages } from "./lib/viewTransition";

/** The nonce server.ts made for this response's Content Security Policy; none in the browser. */
const cspNonce = createIsomorphicFn()
  .server(() => getRequestHeader("x-bh-nonce") || undefined)
  .client(() => undefined);

/**
 * A page opened in place (lib/instantLinks) replaces what was on screen without a document load, so
 * focus would fall to the body and a screen reader would say nothing. Focus moves to the new page's
 * heading instead, which reads its name, as a fresh load would. The workspace's own changes (the map
 * moving, a layer on) keep the same path and leave focus where it is.
 */
function focusNewPage(router: Pick<AnyRouter, "subscribe">) {
  if (typeof window === "undefined") return;
  router.subscribe("onResolved", (e) => {
    if (!e.pathChanged || !e.fromLocation) return;
    requestAnimationFrame(() => {
      const h = document.querySelector<HTMLElement>("main h1, h1");
      if (!h || h.contains(document.activeElement)) return;
      if (!h.hasAttribute("tabindex")) h.setAttribute("tabindex", "-1");
      h.focus({ preventScroll: true });
    });
  });
}

export function getRouter() {
  const nonce = cspNonce();
  const router = createRouter({
    routeTree,
    // Routes are written once, without a language: /es/b/… is matched as /b/…, and every link the
    // router writes carries the current page's language prefix (ADR 0037).
    rewrite: { input: ({ url }) => deLocalizeUrl(url), output: ({ url }) => localizeUrl(url) },
    // Reading pages scroll the document (data-scroll="page"), so the router puts a new page at its top
    // and Back or Forward at the spot it was left; the map's own window never scrolls.
    scrollRestoration: true,
    defaultPreload: "intent",
    // Another building or place on the same page template starts fresh (its tabs, scroll and
    // drawn views), as it did when every link reloaded the document.
    defaultRemountDeps: ({ params }) => params,
    defaultStructuralSharing: true,
    ...(nonce ? { ssr: { nonce } } : {}),
  });
  focusNewPage(router);
  // One page opened in place gives way to the next with a short crossfade (lib/viewTransition).
  fadeBetweenPages(router);
  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
