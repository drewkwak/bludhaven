// Trusted Types: the page enforces `require-trusted-types-for 'script'` (security.ts), so every
// string headed for a DOM XSS sink goes through this default policy. It blesses only script URLs
// the app loads on purpose (its own hashed files under /assets/, which includes MapLibre's worker,
// and Cloudflare Turnstile's loader) and has no HTML or script rule, so innerHTML, eval-like sinks
// and any other script URL are refused. Imported first by the root route; a no-op on the server.
export const TURNSTILE = "https://challenges.cloudflare.com/turnstile/v0/api.js";

export function scriptUrlAllowed(u: string, origin: string): boolean {
  const url = new URL(u, origin);
  if (url.origin === origin) return url.pathname.startsWith("/assets/");
  return url.href.split("?")[0] === TURNSTILE;
}

const tt = (globalThis as { trustedTypes?: { defaultPolicy: unknown; createPolicy(n: string, p: object): unknown } }).trustedTypes;
if (tt && !tt.defaultPolicy && typeof location !== "undefined") {
  tt.createPolicy("default", { createScriptURL: (u: string) => (scriptUrlAllowed(u, location.origin) ? u : null) });
}
