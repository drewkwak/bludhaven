// IndexNow (indexnow.org): Bing and other engines accept a list of changed URLs from a site that
// proves it owns the host by serving its key at /<key>.txt. The key is a Worker secret
// (INDEXNOW_KEY); scripts/seo/indexnow.ts sends the URLs after a production deploy.

/** IndexNow keys: 8 to 128 characters of letters, digits and dashes. */
export const INDEXNOW_KEY_RE = /^[A-Za-z0-9-]{8,128}$/;

/** The key file, only where indexing is on and a well-formed key is set; anything else falls through. */
export function indexNowKeyResponse(pathname: string, key: string | undefined, index: boolean): Response | undefined {
  if (!index || !key || !INDEXNOW_KEY_RE.test(key) || pathname !== `/${key}.txt`) return undefined;
  return new Response(key, {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" },
  });
}
