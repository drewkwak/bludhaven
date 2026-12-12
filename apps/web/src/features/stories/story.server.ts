// The hand-built stories under /s/: interactive pages outside the app shell. Each story is an entry
// in stories.json, its page is stories/<slug>.html, and its images, fonts and data are static files
// under public/s/<slug>/. The Worker serves the page itself so the share tags carry this site's own
// origin, and so it can keep a policy of its own: the page's script and style sheet are inline,
// which the app's nonce policy would block.
// Every story carries a way into Pier about the reader's own place, styled in the story's own look:
// an address box that opens a page through /go (go.ts), the workspace hand-off (/?via=page#ask=…),
// or links to building or business pages. test/story.test.ts fails a story without one.
import type { StoryPath } from "./paths";
import { STORY_POLICY } from "../../security";
import { storyBeacon } from "./beacon";
import type { Money } from "../money/config";
import { withGive } from "./give";
import { withLd } from "./ld";
import { STORIES } from "./list";

export { isStory, isStorySpanish, storyAt, storySpanish } from "./paths";

/** Every page in this folder, by its address: ./<slug>.html is /s/<slug>. */
const PAGES: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob<string>("./*.html", { query: "?raw", import: "default", eager: true })).map(
    ([file, html]) => [`/s/${file.slice(2, -".html".length)}`, html],
  ),
);

/**
 * A story page, published and indexable; `origin` is the site's own
 * (SITE_ORIGIN, else the request's), so a shared link's card and image point back here. `donate`
 * is how the site takes gifts, if it does: the page then ends with its one-line ask (give.ts).
 */
export function storyResponse(path: StoryPath, origin: string, donate?: Money["donate"]): Response {
  const page = PAGES[path];
  if (page === undefined) return new Response("Not found", { status: 404 });
  const story = STORIES.find((s) => s.path === path);
  let html = page.replaceAll("__ORIGIN__", origin).replace("</body>", `${storyBeacon(path)}</body>`);
  if (story) html = withLd(html, story, origin);
  html = withGive(html, donate);
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=300",
      "content-security-policy": STORY_POLICY,
    },
  });
}
