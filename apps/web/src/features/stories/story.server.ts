// The hand-built stories under /s/: interactive pages outside the app shell. Each story is an entry
// in stories.json, its page is stories/<slug>.html, and its images, fonts and data are static files
// under public/s/<slug>/. The Worker serves the page itself so the share tags carry this site's own
// origin, and so it can keep a policy of its own: the page's script and style sheet are inline,
// which the app's nonce policy would block.
import type { StoryPath } from "./paths";

export { isStory, isStorySpanish, storyAt, storySpanish } from "./paths";

/** Every page in this folder, by its address: ./<slug>.html is /s/<slug>. */
const PAGES: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob<string>("./*.html", { query: "?raw", import: "default", eager: true })).map(
    ([file, html]) => [`/s/${file.slice(2, -".html".length)}`, html],
  ),
);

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

/**
 * A story page, published and indexable; `origin` is the site's own
 * (SITE_ORIGIN, else the request's), so a shared link's card and image point back here.
 */
export function storyResponse(path: StoryPath, origin: string): Response {
  const page = PAGES[path];
  if (page === undefined) return new Response("Not found", { status: 404 });
  return new Response(page.replaceAll("__ORIGIN__", origin), {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=300",
      "content-security-policy": POLICY,
    },
  });
}
