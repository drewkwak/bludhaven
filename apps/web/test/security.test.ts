import { describe, expect, test } from "bun:test";
import { STORY_POLICY, WEB_ANALYTICS, applySecurityHeaders, contentSecurityPolicy, makeNonce } from "../src/security";

describe("security headers", () => {
  test("a page gets a nonce CSP with Trusted Types and framing locked", () => {
    const h = new Headers();
    applySecurityHeaders(h, { https: true, nonce: "abc" });
    const csp = h.get("content-security-policy")!;
    expect(csp).toContain("script-src 'self' 'nonce-abc'");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(csp).toContain("require-trusted-types-for 'script'");
    // A policy-name allowlist breaks iMessage link previews (Apple's LinkPresentation).
    expect(csp).not.toMatch(/(^|; )trusted-types /);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("upgrade-insecure-requests");
    expect(h.get("strict-transport-security")).toContain("max-age=63072000");
    expect(h.get("x-content-type-options")).toBe("nosniff");
    expect(h.get("cross-origin-opener-policy")).toBe("same-origin");
    expect(h.get("permissions-policy")).toContain("geolocation=(self)");
    // Rechecked on every load, so a reload after a deploy never reuses a page naming old files.
    expect(h.get("cache-control")).toBe("no-cache");
  });

  test("a page that sets its own caching keeps it; files are left alone", () => {
    const h = new Headers({ "cache-control": "public, max-age=60" });
    applySecurityHeaders(h, { https: true, nonce: "abc" });
    expect(h.get("cache-control")).toBe("public, max-age=60");
    const f = new Headers();
    applySecurityHeaders(f, { https: true });
    expect(f.get("cache-control")).toBeNull();
  });

  test("files get the plain headers and no CSP; plain http gets no HSTS", () => {
    const h = new Headers();
    applySecurityHeaders(h, { https: false });
    expect(h.get("content-security-policy")).toBeNull();
    expect(h.get("strict-transport-security")).toBeNull();
    expect(h.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(contentSecurityPolicy("n", false)).not.toContain("upgrade-insecure-requests");
  });

  test("every page policy lets the Web Analytics beacon load, so visits are counted", () => {
    // The edge injects the beacon; a policy without its host blocked it on every story.
    const scriptSrc = (csp: string) => csp.split("; ").find((d) => d.startsWith("script-src ")) ?? "";
    expect(scriptSrc(contentSecurityPolicy("abc", true))).toContain(WEB_ANALYTICS);
    expect(scriptSrc(STORY_POLICY)).toContain(WEB_ANALYTICS);
    expect(STORY_POLICY).toContain("connect-src 'self'");
  });

  test("nonces are fresh and carry 128 bits", () => {
    const a = makeNonce(), b = makeNonce();
    expect(a).not.toBe(b);
    expect(atob(a).length).toBe(16);
  });
});

import { htmlAllowed, scriptUrlAllowed, TURNSTILE } from "../src/lib/trusted-types";
import { graph } from "../src/features/seo/head";

describe("Trusted Types default policy", () => {
  const o = "https://bludhaven.example";
  test("allows the app's own hashed files and Turnstile's loader", () => {
    expect(scriptUrlAllowed(`${o}/assets/maplibre-gl-worker-abc123.mjs`, o)).toBe(true);
    expect(scriptUrlAllowed(`${TURNSTILE}?render=explicit`, o)).toBe(true);
  });
  test("refuses everything else", () => {
    expect(scriptUrlAllowed(`${o}/pub/manifest.json`, o)).toBe(false);
    expect(scriptUrlAllowed("https://evil.example/assets/x.js", o)).toBe(false);
    expect(scriptUrlAllowed("data:text/javascript,alert(1)", o)).toBe(false);
    expect(scriptUrlAllowed("https://challenges.cloudflare.com/other.js", o)).toBe(false);
  });
});

describe("Trusted Types HTML rule", () => {
  test("JSON-LD from graph() passes, even with markup in its values", () => {
    expect(htmlAllowed(graph([{ "@type": "Place", name: "</script><img src=x onerror=alert(1)>" }]))).toBe(true);
  });
  test("React's empty script element passes; a script with a body does not", () => {
    expect(htmlAllowed("<script></script>")).toBe(true);
    expect(htmlAllowed("<script>alert(1)</script>")).toBe(false);
  });
  test("anything with markup is refused", () => {
    expect(htmlAllowed("<img src=x onerror=alert(1)>")).toBe(false);
    expect(htmlAllowed("text <b>bold</b>")).toBe(false);
  });
});
