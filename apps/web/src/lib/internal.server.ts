// Visits by the site's own people and tools stay out of every visitor count: Cloudflare Web
// Analytics, product events, Ask's question log and field vitals. A request is internal when it
// carries any of these:
//   - the bh_internal cookie, set once per browser by opening /internal?on;
//   - an Ask pass (bh_pass), which only the owner and the QA browser hold;
//   - "PierInternal" in its User-Agent, which automated checks send.
// Nothing here is secret: someone who sets the cookie only removes their own visits from the counts.

export const INTERNAL_COOKIE = "bh_internal";
export const INTERNAL_PATH = "/internal";
/** The User-Agent token automated checks add (scripts, smoke tests, headless browsers). */
export const INTERNAL_UA = "PierInternal";
const DAYS = 400;

export function isInternal(req: Request): boolean {
  const cookie = req.headers.get("cookie") ?? "";
  if (new RegExp(`(?:^|;\\s*)(?:${INTERNAL_COOKIE}=1|bh_pass=)`).test(cookie)) return true;
  return (req.headers.get("user-agent") ?? "").includes(INTERNAL_UA);
}

/** Cloudflare's category for a crawler it has verified ("AI Search", "Page Preview"), or "". */
export function robotCategory(req: Request): string {
  const cf: unknown = Reflect.get(req, "cf");
  const category: unknown = typeof cf === "object" && cf !== null ? Reflect.get(cf, "verifiedBotCategory") : undefined;
  return typeof category === "string" ? category : "";
}

/**
 * Crawlers that run the page's scripts (Meta's meta-externalagent, GPTBot, Googlebot's renderer)
 * send the same view beacons a person's browser does. Cloudflare names verified bots in
 * `cf.verifiedBotCategory`; the agent pattern catches the rest and any request without that field.
 */
const ROBOT_UA = /bot\b|bot\/|crawl|spider|slurp|externalagent|externalhit|webindexer|headlesschrome|lighthouse|google-inspectiontool|googleother/i;

export function isRobot(req: Request): boolean {
  if (robotCategory(req)) return true;
  return ROBOT_UA.test(req.headers.get("user-agent") ?? "") || isRentedFleet(req);
}

/**
 * A scraper that runs the page's scripts and says it is the current Chrome on a Linux desktop, so
 * nothing in a request gives it away. On January 2 2027 it opened a page from each of about 700
 * addresses, nine in ten of them on two carriers that rent addresses out (GTT and NTT America).
 * Both must match: Chrome on Linux from any other network gets in, and so does every other browser
 * on these two.
 */
const RENTED_NETWORKS = new Set([3257, 2914]);
const LINUX_CHROME = /^Mozilla\/5\.0 \(X11; Linux x86_64\) AppleWebKit\/537\.36 \(KHTML, like Gecko\) Chrome\/\d+\.0\.0\.0 Safari\/537\.36$/;

function isRentedFleet(req: Request): boolean {
  const cf: unknown = Reflect.get(req, "cf");
  const asn: unknown = typeof cf === "object" && cf !== null ? Reflect.get(cf, "asn") : undefined;
  return typeof asn === "number" && RENTED_NETWORKS.has(asn) && LINUX_CHROME.test(req.headers.get("user-agent") ?? "");
}

/**
 * A page for an internal visit: `no-transform` stops Cloudflare from injecting the Web Analytics
 * beacon, so the visit never reaches that dashboard.
 */
export function markInternalPage(h: Headers): void {
  const cc = h.get("cache-control");
  if (cc && /\bno-transform\b/.test(cc)) return;
  h.set("cache-control", cc ? `${cc}, no-transform` : "no-cache, no-transform");
}

const plain = (body: string, extra: Record<string, string> = {}) =>
  new Response(body, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex",
      ...extra,
    },
  });

/** GET /internal?on marks this browser, ?off unmarks it, and a bare GET says which it is. */
export function internalResponse(req: Request, url: URL): Response {
  const secure = url.protocol === "https:" ? "; Secure" : "";
  const base = `${INTERNAL_COOKIE}=1; Path=/; HttpOnly; SameSite=Lax`;
  if (url.searchParams.has("on")) {
    return plain("This browser's visits are now left out of the visitor counts.", {
      "set-cookie": `${base}; Max-Age=${DAYS * 86_400}${secure}`,
    });
  }
  if (url.searchParams.has("off")) {
    return plain("This browser's visits count again.", {
      "set-cookie": `${INTERNAL_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`,
    });
  }
  return plain(
    isInternal(req)
      ? "This browser's visits are left out of the visitor counts. Open /internal?off to count them again."
      : "This browser's visits count. Open /internal?on to leave them out.",
  );
}
