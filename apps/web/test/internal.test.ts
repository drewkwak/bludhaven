import { describe, expect, test } from "bun:test";
import { INTERNAL_COOKIE, internalResponse, isInternal, isRobot, markInternalPage } from "../src/lib/internal.server";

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

  test("crawlers that run scripts are robots; ordinary browsers are not", () => {
    const ua = (a: string) => req({ "user-agent": a });
    const chrome = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36";
    expect(isRobot(ua(`${chrome} (compatible; meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler))`))).toBe(true);
    expect(isRobot(ua("Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.4; +https://openai.com/gptbot)"))).toBe(true);
    expect(isRobot(ua("Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"))).toBe(true);
    expect(isRobot(ua("facebookexternalhit/1.1"))).toBe(true);
    expect(isRobot(ua(chrome))).toBe(false);
    expect(isRobot(ua("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1"))).toBe(false);
    expect(isRobot(ua("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36 Edg/144.0.0.0"))).toBe(false);
    const verified = Object.assign(ua(chrome), { cf: { verifiedBotCategory: "AI Crawler" } });
    expect(isRobot(verified)).toBe(true);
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
