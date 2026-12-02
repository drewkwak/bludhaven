// The language of a server function call (ADR 0037). A call to /_serverFn/… has no language in its
// own URL, so it answers in the language of the page that made it: same-origin requests send the full
// Referer under the site's referrer policy (strict-origin-when-cross-origin, security.ts).
import { defineCustomServerStrategy, extractLocaleFromUrl } from "../paraglide/runtime.js";

export function serverFnLocale(request: Request): string | undefined {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/_serverFn/")) return undefined;
  const ref = request.headers.get("referer");
  if (!ref) return undefined;
  try {
    const from = new URL(ref);
    return from.origin === url.origin ? extractLocaleFromUrl(from) : undefined;
  } catch {
    return undefined;
  }
}

defineCustomServerStrategy("custom-referer", {
  getLocale: (request) => (request ? serverFnLocale(request) : undefined),
});
