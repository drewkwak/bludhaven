// Response headers for every page and file the web Worker serves: a nonce-based Content Security
// Policy on HTML, and the usual hardening headers on everything. Kept free of Worker imports so the
// unit tests can call it directly.

/** Hosts the browser talks to besides this origin: NYC Planning's GeoSearch (address lookups). */
const CONNECT = ["https://geosearch.planninglabs.nyc"];
/** Cloudflare Turnstile, loaded only when Ask's server asks to check a visitor (features/ask/Pool). */
const TURNSTILE = "https://challenges.cloudflare.com";
/**
 * Cloudflare Web Analytics: the edge adds its beacon script to every page (unless the visit is
 * internal, lib/internal.server), and the beacon reports to this origin's /cdn-cgi/rum. A page
 * whose policy leaves this host out blocks the beacon, and its visits never reach the dashboard.
 */
export const WEB_ANALYTICS = "https://static.cloudflareinsights.com";

/** A fresh nonce per HTML response: 128 random bits, base64. */
export function makeNonce(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...b));
}

/**
 * The policy. Scripts run only from this origin or with the response's nonce (TanStack Start puts
 * it on its inline hydration scripts). MapLibre's worker is a same-origin module file, so workers
 * need no blob:. Inline style attributes stay allowed (React sets positions and sizes through
 * them); style elements do not. Trusted Types lock the DOM sinks (innerHTML, script URLs).
 */
export function contentSecurityPolicy(nonce: string, https: boolean): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' ${TURNSTILE} ${WEB_ANALYTICS}`,
    "script-src-attr 'none'",
    `style-src 'self' 'nonce-${nonce}'`,
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self' ${CONNECT.join(" ")}`,
    "worker-src 'self' blob:",
    `frame-src ${TURNSTILE}`,
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    // DOM XSS sinks take only Trusted Types; the default policy is lib/trusted-types.ts. No
    // `trusted-types <names>` allowlist: any such directive makes Apple's link previews
    // (iMessage, Messages on the Mac) fail outright, so a shared link showed only the bare domain.
    "require-trusted-types-for 'script'",
    ...(https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

/**
 * The stories' policy (features/stories): everything from this origin, the page's own inline script
 * and styles, and the Web Analytics beacon. Without the beacon's host a story is never counted.
 */
export const STORY_POLICY = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${WEB_ANALYTICS}`,
  "script-src-attr 'none'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

/** Sets the hardening headers on a response's (mutable) headers. `nonce` marks an HTML page. */
export function applySecurityHeaders(h: Headers, { https, nonce }: { https: boolean; nonce?: string }): void {
  h.set("x-content-type-options", "nosniff");
  h.set("referrer-policy", "strict-origin-when-cross-origin");
  // Geolocation is the only powerful feature the app uses (Near me on the map and in lists, My area in the header).
  h.set("permissions-policy", "geolocation=(self), camera=(), microphone=(), payment=(), usb=(), interest-cohort=(), browsing-topics=()");
  if (https) h.set("strict-transport-security", "max-age=63072000; includeSubDomains");
  // A response that brings its own policy (the ops report) keeps it.
  if (nonce && !h.has("content-security-policy")) {
    h.set("content-security-policy", contentSecurityPolicy(nonce, https));
    h.set("cross-origin-opener-policy", "same-origin");
    h.set("x-frame-options", "DENY");
  }
  // A page names this build's hashed files, which a deploy replaces: the browser must recheck a page
  // before reusing it, or a reload after a deploy can land on a copy that points at files now gone.
  if (nonce && !h.has("cache-control")) h.set("cache-control", "no-cache");
}
