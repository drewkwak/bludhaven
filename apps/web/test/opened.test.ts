import { describe, expect, test } from "bun:test";
import { mustOpen, notServed, openingResponse, unmarked, unmarkScript } from "../src/features/seo/opened.server";

const chrome = (v: number, more = "") =>
  `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v}.0.0.0 Safari/537.36${more}`;
const FIREFOX = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:151.0) Gecko/20100101 Firefox/151.0";
const ask = (ua: string, o: { path?: string; headers?: Record<string, string>; method?: string } = {}) =>
  new Request(`https://example.test${o.path ?? "/b/1009720001"}`, {
    method: o.method ?? "GET",
    headers: { "user-agent": ua, "sec-fetch-mode": "navigate", "sec-fetch-site": "none", ...o.headers },
  });

describe("the opening page", () => {
  test("an old browser with no link behind it opens the page through its script", () => {
    for (const ua of [chrome(153), chrome(148, " Edg/148.0.0.0"), FIREFOX])
      expect([ua, mustOpen(ask(ua))]).toEqual([ua, true]);
    expect(
      mustOpen(ask(chrome(153), { headers: { "sec-fetch-mode": "", "sec-fetch-site": "", accept: "text/html,*/*" } })),
    ).toBe(true);
  });

  test("current browsers, links, search engines, previews and our own checks go straight in", () => {
    for (const ua of [
      chrome(159),
      chrome(160, " Edg/160.0.0.0"),
      chrome(116).replace(
        "(Windows NT 10.0; Win64; x64)",
        "(compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
      ),
      `${chrome(141)} OPR/126.0.0.0`,
      "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1",
      "facebookexternalhit/1.1",
      `${chrome(137)} Chrome-Lighthouse PierInternal`,
      "",
    ])
      expect([ua, mustOpen(ask(ua))]).toEqual([ua, false]);
    expect(mustOpen(ask(chrome(153), { headers: { "sec-fetch-site": "cross-site" } }))).toBe(false);
    expect(mustOpen(ask(chrome(153), { headers: { referer: "https://www.google.com/" } }))).toBe(false);
  });

  test("an old browser following a link on this site opens the page through its script, still as a visit from here", async () => {
    const here = { "sec-fetch-site": "same-origin", referer: "https://example.test/es/b/1009720001" };
    for (const headers of [here, { ...here, referer: "" }, { ...here, "sec-fetch-site": "" }, { ...here, "sec-fetch-site": "none" }]) {
      const req = ask(chrome(153), { path: "/es/suggest?page=%2Fb%2F1009720001", headers });
      expect([headers, mustOpen(req)]).toEqual([headers, true]);
    }
    expect(await notServed(ask(chrome(153), { headers: here }), false)?.text()).toContain('content="same-origin"');
    expect(await notServed(ask(chrome(153)), false)?.text()).toContain('content="no-referrer"');
    expect(mustOpen(ask(chrome(159), { headers: here }))).toBe(false);
    expect(mustOpen(ask(chrome(153), { path: "/pub/data/x.csv", headers: here }))).toBe(false);
    expect(mustOpen(ask(chrome(153), { path: "/llms.txt" }))).toBe(false);
    expect(mustOpen(ask(chrome(153), { headers: { referer: "https://example.test.other.example/" } }))).toBe(false);
  });

  test("files, the app's own requests and posts are never asked", () => {
    const fetched = { "sec-fetch-mode": "cors", "sec-fetch-site": "same-origin", accept: "*/*" };
    expect(mustOpen(ask(chrome(153), { path: "/pub/manifest.json", headers: fetched }))).toBe(false);
    expect(mustOpen(ask(chrome(153), { path: "/pub/x.json", headers: { ...fetched, "sec-fetch-site": "none" } }))).toBe(
      false,
    );
    expect(mustOpen(ask(chrome(153), { method: "POST" }))).toBe(false);
  });

  test("a crawler that is kept out is refused even with the mark; an opened page is served", () => {
    expect(
      notServed(ask("Mozilla/5.0 (compatible; GPTBot/1.2)", { path: "/b/1" }), true)?.headers.get("content-type"),
    ).toContain("text/plain");
    expect(notServed(ask(chrome(153)), false)?.headers.get("content-type")).toContain("text/html");
    expect(notServed(ask(chrome(153)), true)).toBeUndefined();
  });

  test("the mark lets the page through once, and comes off without touching the rest of the address", async () => {
    expect(mustOpen(ask(chrome(153), { path: "/b/1?opened=1" }))).toBe(false);
    expect(unmarked(ask(chrome(153), { path: "/b/1?opened=1" }))?.url).toBe("https://example.test/b/1");
    const map = unmarked(ask(chrome(153), { path: "/?layers=asp,subway&at=40.7,-74&opened=1" }));
    expect(map?.url).toBe("https://example.test/?layers=asp,subway&at=40.7,-74");
    expect(map?.headers.get("user-agent")).toBe(chrome(153));
    expect(unmarked(ask(chrome(153), { path: "/b/1?opened=10" }))).toBeUndefined();
    const r = openingResponse("n0nce");
    expect(r.status).toBe(403);
    expect(r.headers.get("cache-control")).toContain("no-store");
    expect(await r.text()).toContain('<script nonce="n0nce">location.replace(location.origin+');
    expect(unmarkScript("n0nce")).toContain('nonce="n0nce"');
  });
});
