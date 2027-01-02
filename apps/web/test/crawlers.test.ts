import { describe, expect, test } from "bun:test";
import { KEPT_OUT, robotsTxt } from "../src/features/seo/crawl";
import { turnedAway } from "../src/features/seo/crawlers.server";
import { isCounted, isRobot } from "../src/lib/internal.server";

const ask = (ua: string, o: { category?: string; path?: string; fetchMode?: boolean } = {}) =>
  Object.assign(
    new Request(`https://example.test${o.path ?? "/b/1009720001"}`, {
      headers: { "user-agent": ua, ...(o.fetchMode ? { "sec-fetch-mode": "navigate" } : {}) },
    }),
    o.category ? { cf: { verifiedBotCategory: o.category } } : {},
  );
const CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1";
const IMESSAGE =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_1) AppleWebKit/601.2.4 (KHTML, like Gecko) Version/9.0.1 Safari/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0";

describe("who may read the site", () => {
  test("search engines, link previews and assistants someone asked get in", () => {
    for (const [ua, category] of [
      ["Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", "Search Engine Crawler"],
      [
        "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/149.0.0.0 Safari/537.36",
        "Search Engine Crawler",
      ],
      ["Googlebot-Image/1.0", "Search Engine Crawler"],
      [
        "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/116.0.1938.76 Safari/537.36",
        "Search Engine Crawler",
      ],
      ["facebookexternalhit/1.1", "Page Preview"],
      [IMESSAGE, undefined],
      ["Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)", undefined],
      ["Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)", undefined],
      ["Mozilla/5.0 (compatible; redditbot/1.0; +http://www.reddit.com/feedback)", undefined],
      ["SomeNewPreview/1.0 bot", "Page Preview"],
      ["Stripe/1.0 (+https://stripe.com/docs/webhooks)", "Webhooks"],
      [
        "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot",
        "AI Assistant",
      ],
    ] as const)
      expect([ua, turnedAway(ask(ua, category ? { category } : {}))]).toEqual([ua, false]);
  });

  test("the other crawlers are turned away, and robots.txt stays readable to them", () => {
    for (const [ua, category] of [
      [
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15 (Applebot/0.1; +http://www.apple.com/go/applebot)",
        "AI Search",
      ],
      ["Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)", "Search Engine Optimization"],
      [
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 (compatible; meta-webindexer/1.1)",
        undefined,
      ],
      ["Mozilla/5.0 (compatible; GPTBot/1.2)", "AI Crawler"],
      ["Mozilla/5.0 (compatible; ExaSearchBot-Images/1.0)", "Search Engine Crawler"],
    ] as const) {
      expect([ua, turnedAway(ask(ua, category ? { category } : {}))]).toEqual([ua, true]);
      expect(turnedAway(ask(ua, { ...(category ? { category } : {}), path: "/robots.txt" }))).toBe(false);
    }
  });

  test("a crawler robots.txt names is turned away whatever category Cloudflare gives it", () => {
    for (const ua of KEPT_OUT) expect([ua, turnedAway(ask(`Mozilla/5.0 (compatible; ${ua}/1.1)`, { category: "Page Preview" }))]).toEqual([ua, true]);
  });

  test("a browser gets in; a script with a browser's name and none of its headers does not", () => {
    expect(turnedAway(ask(CHROME, { fetchMode: true }))).toBe(false);
    expect(turnedAway(ask(CHROME))).toBe(true);
    // Older iPhones, apps' own browsers and plain tools are not judged.
    for (const ua of [IPHONE, `${CHROME} MicroMessenger/8.0`, "curl/8.0", ""])
      expect([ua, turnedAway(ask(ua))]).toEqual([ua, false]);
    expect(turnedAway(ask(`${CHROME} PierInternal`))).toBe(false);
  });

  test("a browser run by a script gives its full build number, which Chrome itself stopped sending", () => {
    const linux = (v: string, more = "") => `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v}${more} Safari/537.36`;
    expect(turnedAway(ask(linux("143.0.7499.4"), { fetchMode: true }))).toBe(true);
    expect(turnedAway(ask(linux("143.0.0.0"), { fetchMode: true }))).toBe(false);
    expect(turnedAway(ask(`${linux("143.0.7499.4")} PierInternal`, { fetchMode: true }))).toBe(false);
    // Desktop apps, Android's in-app browser, and Chrome from before the change still send theirs.
    for (const ua of [
      linux("142.0.7444.59", " Electron/39.0.0"),
      "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UD1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.7499.34 Mobile Safari/537.36",
      linux("99.0.4844.51"),
    ])
      expect([ua, turnedAway(ask(ua, { fetchMode: true }))]).toEqual([ua, false]);
  });

  test("robots.txt asks the same crawlers to stop and leaves the rest as they were", () => {
    const txt = robotsTxt({ origin: "https://example.test", index: true });
    const [shut, open] = txt.split("\n\n");
    for (const ua of ["Applebot", "AhrefsBot", "GPTBot", "ClaudeBot", "PerplexityBot", "meta-webindexer"])
      expect(shut).toContain(`User-agent: ${ua}\n`);
    expect(shut).toEndWith("Disallow: /");
    expect(shut).not.toMatch(/google|bing|facebookexternalhit|twitterbot/i);
    expect(open).toStartWith("User-agent: *\nAllow: /\n");
  });
});

test("the scraper posing as Chrome on Linux is known by its network and its browser together", () => {
  const on = (asn: number, ua: string) => {
    const req = Object.assign(ask(ua, { fetchMode: true }), { cf: { asn } });
    return [isRobot(req), turnedAway(req)];
  };
  const linux = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36";
  // Neither counted as a visit nor served.
  for (const asn of [3257, 2914, 212238, 62874]) expect(on(asn, linux)).toEqual([true, true]);
  // The same browser at home, other browsers on the same network, and our own checks.
  expect(on(7922, linux)).toEqual([false, false]);
  for (const ua of [CHROME, IPHONE, IMESSAGE.replace(/ facebook.*/, "")]) expect(on(3257, ua)).toEqual([false, false]);
  expect(on(3257, `${linux} PierInternal`)[1]).toBe(false);
  // Google, Bing and link previews get in from any network.
  for (const ua of ["Mozilla/5.0 (compatible; Googlebot/2.1)", "Mozilla/5.0 (compatible; bingbot/2.0)", IMESSAGE])
    expect(on(3257, ua)[1]).toBe(false);
});

test("Chrome on a Linux desktop is served but not counted, whatever its network; other browsers are counted", () => {
  const linux = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/160.0.0.0 Safari/537.36";
  expect(isCounted(ask(linux, { fetchMode: true }))).toBe(false);
  expect(turnedAway(ask(linux, { fetchMode: true }))).toBe(false);
  const firefox = "Mozilla/5.0 (X11; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0";
  const android = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36";
  for (const ua of [CHROME, IPHONE, firefox, android]) expect([ua, isCounted(ask(ua, { fetchMode: true }))]).toEqual([ua, true]);
  expect(isCounted(ask(`${CHROME} PierInternal`))).toBe(false);
  expect(isCounted(ask("Googlebot/2.1", { category: "Search Engine Crawler" }))).toBe(false);
});
