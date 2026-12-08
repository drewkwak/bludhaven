// Where a visit came from (C12 "from" event). Two sources: the short link pier.nyc/ig, which the
// Instagram bio uses because Instagram's in-app browser often sends no referrer, and the referring
// site's host for any other link. Only the host is kept, never the page or anything about the visitor.

/** The short link's path, and the query it adds so the first page view can be counted. */
export const IG_PATH = "/ig";
const IG_PARAM = "from";

/** Where pier.nyc/ig sends a visitor (the home page, marked once), or undefined for any other path. */
export function shortLink(url: URL): string | undefined {
  // pier.nyc/help, the short link shared for the benefits checkup.
  if (url.pathname === "/help" || url.pathname === "/help/") return new URL(`/benefits${url.search}`, url).href;
  if (url.pathname !== IG_PATH && url.pathname !== `${IG_PATH}/`) return undefined;
  return new URL(`/?${IG_PARAM}=ig`, url).href;
}

/** Link-redirect hosts that stand for their site (Instagram and Facebook wrap outbound links). */
const SHIM = /^(?:l|lm|m)\.(instagram|facebook)\.com$/;

/** The "from" detail of a visit with no referrer: typed, bookmarked, or opened from an app. */
export const DIRECT = "direct";

/**
 * The "from" detail for this page load: "ig" for the short link, "site:<host>" for another site,
 * "direct" when there is no referrer, or undefined for a page reached from this site (not a new
 * visit). Each "from" event is one visit, the way Web Analytics counts them.
 */
export function sourceOf(search: string, referrer: string, host: string): string | undefined {
  if (new URLSearchParams(search).get(IG_PARAM) === "ig") return "ig";
  if (!referrer) return DIRECT;
  let h: string;
  try {
    h = new URL(referrer).hostname.toLowerCase();
  } catch {
    return undefined;
  }
  h = h.replace(/^www\./, "").replace(SHIM, "$1.com");
  if (!/^[a-z0-9.-]{1,43}$/.test(h) || h === host.toLowerCase().replace(/^www\./, "")) return undefined;
  return `site:${h}`;
}

/** The address bar without the short link's marker, so a copied link isn't counted as Instagram again. */
export function withoutMarker(href: string): string | undefined {
  const u = new URL(href);
  if (!u.searchParams.has(IG_PARAM)) return undefined;
  u.searchParams.delete(IG_PARAM);
  return `${u.pathname}${u.search}${u.hash}`;
}
