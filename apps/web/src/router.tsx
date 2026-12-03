import { createRouter } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { routeTree } from "./routeTree.gen";
import { deLocalizeUrl, localizeUrl } from "./paraglide/runtime.js";

/** The nonce server.ts made for this response's Content Security Policy; none in the browser. */
const cspNonce = createIsomorphicFn()
  .server(() => getRequestHeader("x-bh-nonce") || undefined)
  .client(() => undefined);

export function getRouter() {
  const nonce = cspNonce();
  return createRouter({
    routeTree,
    // Routes are written once, without a language: /es/b/… is matched as /b/…, and every link the
    // router writes carries the current page's language prefix (ADR 0037).
    rewrite: { input: ({ url }) => deLocalizeUrl(url), output: ({ url }) => localizeUrl(url) },
    scrollRestoration: false,
    defaultPreload: "intent",
    // Another building or place on the same page template starts fresh (its tabs, scroll and
    // drawn views), as it did when every link reloaded the document.
    defaultRemountDeps: ({ params }) => params,
    defaultStructuralSharing: true,
    ...(nonce ? { ssr: { nonce } } : {}),
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
