import { describe, expect, test } from "bun:test";
import { applySecurityHeaders, contentSecurityPolicy, makeNonce } from "../src/security";

describe("security headers", () => {
  test("a page gets a nonce CSP with Trusted Types and framing locked", () => {
    const h = new Headers();
    applySecurityHeaders(h, { https: true, nonce: "abc" });
    const csp = h.get("content-security-policy")!;
    expect(csp).toContain("script-src 'self' 'nonce-abc'");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(csp).toContain("require-trusted-types-for 'script'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("upgrade-insecure-requests");
    expect(h.get("strict-transport-security")).toContain("max-age=63072000");
    expect(h.get("x-content-type-options")).toBe("nosniff");
    expect(h.get("cross-origin-opener-policy")).toBe("same-origin");
    expect(h.get("permissions-policy")).toContain("geolocation=(self)");
  });

  test("files get the plain headers and no CSP; plain http gets no HSTS", () => {
    const h = new Headers();
    applySecurityHeaders(h, { https: false });
    expect(h.get("content-security-policy")).toBeNull();
    expect(h.get("strict-transport-security")).toBeNull();
    expect(h.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(contentSecurityPolicy("n", false)).not.toContain("upgrade-insecure-requests");
  });

  test("nonces are fresh and carry 128 bits", () => {
    const a = makeNonce(), b = makeNonce();
    expect(a).not.toBe(b);
    expect(atob(a).length).toBe(16);
  });
});
