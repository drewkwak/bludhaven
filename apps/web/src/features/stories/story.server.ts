// /s/building-sales-and-construction: the interactive story on building sales and construction
// complaints, a hand-built page outside the app shell. Its images, fonts and data are static files
// under public/s/building-sales-and-construction/. The Worker serves the page itself so the share
// tags carry this site's own origin, and so it can keep a policy of its own: the page's script and
// style sheet are inline, which the app's nonce policy would block.
import page from "./building-sales.html?raw";

export const STORY_PATH = "/s/building-sales-and-construction";

/** The story's policy: everything from this origin, its own inline script and styles, nothing else. */
const POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "script-src-attr 'none'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

/** Whether a path is the story (with or without a trailing slash). */
export const isStory = (path: string) => path === STORY_PATH || path === `${STORY_PATH}/`;

/**
 * The story page. Not indexed until it is approved for publication; `origin` is the site's own
 * (SITE_ORIGIN, else the request's), so a shared link's card and image point back here.
 */
export function storyResponse(origin: string): Response {
  return new Response(page.replaceAll("__ORIGIN__", origin), {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=300",
      "x-robots-tag": "noindex",
      "content-security-policy": POLICY,
    },
  });
}
