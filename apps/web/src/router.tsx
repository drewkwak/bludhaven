import { createRouter } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { routeTree } from "./routeTree.gen";

/** The nonce server.ts made for this response's Content Security Policy; none in the browser. */
const cspNonce = createIsomorphicFn()
  .server(() => getRequestHeader("x-bh-nonce") || undefined)
  .client(() => undefined);

export function getRouter() {
  const nonce = cspNonce();
  return createRouter({ routeTree, scrollRestoration: false, defaultPreload: "intent", defaultStructuralSharing: true, ...(nonce ? { ssr: { nonce } } : {}) });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
