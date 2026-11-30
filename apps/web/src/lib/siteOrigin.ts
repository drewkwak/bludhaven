/**
 * Another custom hostname (www, say) answers with a redirect to SITE_ORIGIN, so a page has one
 * address. workers.dev and local hosts are left alone: staging's QA and e2e use them.
 */
export function toSiteOrigin(url: URL, siteOrigin: string | undefined): string | undefined {
  if (!siteOrigin) return undefined;
  const site = new URL(siteOrigin);
  if (
    url.host === site.host ||
    url.hostname.endsWith(".workers.dev") ||
    url.hostname === "localhost" ||
    url.hostname === "127.0.0.1"
  )
    return undefined;
  return `${site.origin}${url.pathname}${url.search}`;
}
