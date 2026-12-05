import { describe, expect, test } from "bun:test";
import { INTERNAL_COOKIE, internalResponse, isInternal, markInternalPage } from "../src/lib/internal.server";

const req = (headers: Record<string, string> = {}) => new Request("https://example.test/", { headers });
const at = (u: string) => new URL(`https://example.test${u}`);

describe("internal traffic", () => {
  test("the cookie, an Ask pass or the User-Agent token mark a visit as ours", () => {
    expect(isInternal(req())).toBe(false);
    expect(isInternal(req({ cookie: `a=b; ${INTERNAL_COOKIE}=1` }))).toBe(true);
    expect(isInternal(req({ cookie: "bh_pass=qa.123.abc" }))).toBe(true);
    expect(isInternal(req({ "user-agent": "Mozilla/5.0 Chrome-Lighthouse PierInternal" }))).toBe(true);
    expect(isInternal(req({ cookie: `x${INTERNAL_COOKIE}=1; bh_s=1` }))).toBe(false);
    expect(isInternal(req({ cookie: `${INTERNAL_COOKIE}=0` }))).toBe(false);
  });

  test("an internal page asks Cloudflare not to transform it, so no analytics beacon is added", () => {
    const h = new Headers({ "cache-control": "no-cache" });
    markInternalPage(h);
    expect(h.get("cache-control")).toBe("no-cache, no-transform");
    markInternalPage(h);
    expect(h.get("cache-control")).toBe("no-cache, no-transform");
    const bare = new Headers();
    markInternalPage(bare);
    expect(bare.get("cache-control")).toBe("no-cache, no-transform");
  });

  test("/internal?on sets the cookie, ?off clears it, a bare visit says which", async () => {
    const on = internalResponse(req(), at("/internal?on"));
    expect(on.headers.get("set-cookie")).toContain(`${INTERNAL_COOKIE}=1;`);
    expect(on.headers.get("set-cookie")).toContain("Secure");
    expect(on.headers.get("x-robots-tag")).toBe("noindex");
    const off = internalResponse(req(), at("/internal?off"));
    expect(off.headers.get("set-cookie")).toContain("Max-Age=0");
    expect(await internalResponse(req({ cookie: `${INTERNAL_COOKIE}=1` }), at("/internal")).text()).toContain(
      "left out",
    );
    expect(await internalResponse(req(), at("/internal")).text()).toContain("count. Open");
    expect(internalResponse(req(), at("/internal")).headers.get("set-cookie")).toBeNull();
  });
});
