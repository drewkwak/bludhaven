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
import { langOf } from "../analytics/shape";
import type { Money } from "../money/config";
import { withGive } from "./give";
import { withLetter } from "../letter/inline";
import { withLd } from "./ld";
import { STORIES } from "./list";

export { isStory, isStorySpanish, storyAt, storySpanish } from "./paths";

/** Stories translated into a language: ./<lang>/<slug>.html is /<lang>/s/<slug> (Chinese, noindex for now). */
const TRANSLATED: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob<string>("./zh-*/*.html", { query: "?raw", import: "default", eager: true })).map(
    ([file, html]) => {
      const [lang, name] = file.slice(2, -".html".length).split("/");
      return [`/${lang}/s/${name}`, html];
    },
  ),
);

/** A translated story's page at its own address, or undefined when the story has none in that language. */
export function storyTranslationResponse(path: string, origin: string, donate?: Money["donate"]): Response | undefined {
  const page = TRANSLATED[path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path];
  if (page === undefined) return undefined;
  const lang = path.split("/")[1] ?? "";
  const english = path.slice(lang.length + 1);
  let html = page.replaceAll("__ORIGIN__", origin).replace("</body>", `${storyBeacon(english, langOf(path))}</body>`);
  html = withGive(html, donate, lang);
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=300",
      "content-security-policy": STORY_POLICY,
      "x-robots-tag": "noindex",
    },
  });
}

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
 * `letter` is whether mail is on: the weekly letter's signup then follows that line (features/letter).
 */
export function storyResponse(path: StoryPath, origin: string, donate?: Money["donate"], letter = false): Response {
  const page = PAGES[path];
  if (page === undefined) return new Response("Not found", { status: 404 });
  const story = STORIES.find((s) => s.path === path);
  let html = page.replaceAll("__ORIGIN__", origin).replace("</body>", `${storyBeacon(path)}</body>`);
  if (story) html = withLd(html, story, origin);
  // The letter's signup goes after the donation line, so it is placed before that line fills its mark.
  html = withGive(withLetter(html, letter), donate);
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=300",
      "content-security-policy": STORY_POLICY,
    },
  });
}
