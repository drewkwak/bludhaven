// Trusted Types: the page enforces `require-trusted-types-for 'script'` (security.ts), so every
// string headed for a DOM XSS sink goes through this default policy. It blesses only script URLs
// the app loads on purpose (its own hashed files under /assets/, which includes MapLibre's worker,
// and Cloudflare Turnstile's loader), and HTML only when it holds no markup at all (no "<", so the
// parser can make nothing but text). That is the JSON-LD the router writes into
// <script type="application/ld+json"> on client navigation (seo/head.ts escapes every "<"), and the
// empty script React makes to hold it: without them, Back to a page with structured data threw
// "requires TrustedHTML" and broke the view.
// Script sinks (eval-like) have no rule, and any other script URL is refused. Imported first by the
// root route; a no-op on the server.
export const TURNSTILE = "https://challenges.cloudflare.com/turnstile/v0/api.js";

export function scriptUrlAllowed(u: string, origin: string): boolean {
  const url = new URL(u, origin);
  if (url.origin === origin) return url.pathname.startsWith("/assets/");
  return url.href.split("?")[0] === TURNSTILE;
}

/**
 * HTML with no "<" cannot create an element, an attribute or a script: it parses to text only.
 * The one markup allowed is React's own: it creates a <script> element on the client by setting a
 * div's innerHTML to an empty script, so the element can never run (scripts parsed by innerHTML don't).
 */
export const htmlAllowed = (html: string): boolean => !html.includes("<") || html === "<script></script>";

const tt = (globalThis as { trustedTypes?: { defaultPolicy: unknown; createPolicy(n: string, p: object): unknown } }).trustedTypes;
if (tt && !tt.defaultPolicy && typeof location !== "undefined") {
  tt.createPolicy("default", {
    createScriptURL: (u: string) => (scriptUrlAllowed(u, location.origin) ? u : null),
    createHTML: (h: string) => (htmlAllowed(h) ? h : null),
  });
}
