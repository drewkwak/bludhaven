// Which crawlers may read the site. In December 2026 crawlers made well over 85% of production's
// requests, and drawing pages and share cards for them was nearly all of its cost. The ones that
// bring people are let in: Google, Bing and DuckDuckGo, link previews, and an assistant opening a
// page because someone asked it to. robots.txt names the rest (crawl.ts); this turns away those
// that come anyway, before any page is made.
import { isInternal, isRobot, robotCategory } from "../../lib/internal.server";
import { KEPT_OUT as NAMED } from "./crawl";

export const SEARCH =
  /googlebot|google-inspectiontool|googleother|adsbot-google|storebot-google|chrome-lighthouse|bingbot|bingpreview|adidxbot|duckduckbot|duckassistbot/i;
/** iMessage's preview names facebookexternalhit and Twitterbot; Signal's names WhatsApp. */
export const LINK_PREVIEW =
  /facebookexternalhit|facebot|twitterbot|linkedinbot|slackbot|slack-imgproxy|discordbot|telegrambot|whatsapp|pinterest|redditbot|snapchat|snap url preview|skypeuripreview|bluesky|cardyb|mastodon|embedly|iframely|viber|kakaotalk/i;
export const ASKED_BY_A_PERSON = /chatgpt-user|claude-user|perplexity-user|mistralai-user/i;

/** Cloudflare's categories for the crawlers that are kept out. Its others (webhooks, accessibility, uptime checks) are let in. */
const KEPT_OUT = new Set(["AI Crawler", "AI Search", "Search Engine Optimization", "Search Engine Crawler"]);

/** The crawlers robots.txt names stay out whatever category Cloudflare gives them. */
const NAMED_UA = new RegExp(NAMED.join("|"), "i");

/** Stays open to everyone: a crawler has to read robots.txt to learn that it should stop. */
const ALWAYS_OPEN = "/robots.txt";

/**
 * A script claiming to be a current Chrome, Edge or Firefox. Those browsers have sent Sec-Fetch-Mode
 * with every https request since 2020 and 2021, and a page can't remove it. Safari only joined in
 * 2023, and apps with a browser of their own vary, so neither is judged.
 */
export function posesAsBrowser(req: Request): boolean {
  const ua = req.headers.get("user-agent") ?? "";
  if (new URL(req.url).protocol !== "https:" || req.headers.has("sec-fetch-mode")) return false;
  if (/; wv\)|micromessenger|xiaohongshu|fban|fbav|instagram|crios|fxios|edgios/i.test(ua)) return false;
  const version = Number(/(?:Chrome|Firefox)\/(\d+)/.exec(ua)?.[1] ?? 0);
  return version >= 100;
}

/**
 * Playwright and Puppeteer name Chrome's full build (Chrome/143.0.7499.4). Chrome itself has sent
 * zeros there (Chrome/143.0.0.0) since 2023; apps built on it add a name of their own or "wv".
 */
const SCRIPTED = /^Mozilla\/5\.0 \((?:X11|Macintosh|Windows NT)[^)]*\) AppleWebKit\/537\.36 \(KHTML, like Gecko\) Chrome\/1[2-9]\d\.0\.[1-9]\d*\.\d+ Safari\/537\.36$/;

/** A reader that is asked to stay out. Posts (webhooks, forms) are never judged, and our own checks (PierInternal) always pass. */
export function turnedAway(req: Request): boolean {
  if (req.method !== "GET" && req.method !== "HEAD") return false;
  if (new URL(req.url).pathname === ALWAYS_OPEN || isInternal(req)) return false;
  const ua = req.headers.get("user-agent") ?? "";
  if (SEARCH.test(ua) || LINK_PREVIEW.test(ua) || ASKED_BY_A_PERSON.test(ua)) return false;
  if (NAMED_UA.test(ua)) return true;
  const category = robotCategory(req);
  if (category) return KEPT_OUT.has(category);
  return isRobot(req) || SCRIPTED.test(ua) || posesAsBrowser(req);
}

export const turnedAwayResponse = () =>
  new Response("Automated reading of this site is limited to search engines and link previews. See /robots.txt.\n", {
    status: 403,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
