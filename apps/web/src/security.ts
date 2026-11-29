// Response headers for every page and file the web Worker serves: a nonce-based Content Security
// Policy on HTML, and the usual hardening headers on everything. Kept free of Worker imports so the
// unit tests can call it directly.

/** Hosts the browser talks to besides this origin: NYC Planning's GeoSearch (address lookups). */
const CONNECT = ["https://geosearch.planninglabs.nyc"];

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
    `script-src 'self' 'nonce-${nonce}'`,
    "script-src-attr 'none'",
    `style-src 'self' 'nonce-${nonce}'`,
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self' ${CONNECT.join(" ")}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    // DOM XSS sinks take only Trusted Types; the one policy is MapLibre's worker URL (packages/map).
    "require-trusted-types-for 'script'",
    "trusted-types default",
    ...(https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

/** Sets the hardening headers on a response's (mutable) headers. `nonce` marks an HTML page. */
export function applySecurityHeaders(h: Headers, { https, nonce }: { https: boolean; nonce?: string }): void {
  h.set("x-content-type-options", "nosniff");
  h.set("referrer-policy", "strict-origin-when-cross-origin");
  // Geolocation is the only powerful feature the app uses ("Near me").
  h.set("permissions-policy", "geolocation=(self), camera=(), microphone=(), payment=(), usb=(), interest-cohort=(), browsing-topics=()");
  if (https) h.set("strict-transport-security", "max-age=63072000; includeSubDomains");
  if (nonce) {
    h.set("content-security-policy", contentSecurityPolicy(nonce, https));
    h.set("cross-origin-opener-policy", "same-origin");
    h.set("x-frame-options", "DENY");
  }
}
