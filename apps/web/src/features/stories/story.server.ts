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
import { withLetter } from "../letter/inline";
import { withLd } from "./ld";
import { STORIES } from "./list";
import { INDEXED } from "../../lib/i18n";
import { TRANSLATED_CARDS } from "./translations";

export { isStory, isStorySpanish, storyAt, storySpanish } from "./paths";

/**
 * Stories translated into a language: ./<lang>/<slug>.html is /<lang>/s/<slug>. Pages in a language
 * the site indexes (lib/i18n INDEXED: Spanish) are indexable; the rest (Chinese, for now) are not.
 */
const TRANSLATED: Record<string, string> = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>(["./es/*.html", "./zh-*/*.html"], { query: "?raw", import: "default", eager: true }),
  ).map(
    ([file, html]) => {
      const [lang, name] = file.slice(2, -".html".length).split("/");
      return [`/${lang}/s/${name}`, html];
    },
  ),
);

const indexed = (lang: string) => (INDEXED as readonly string[]).includes(lang);

/**
 * The story's addresses in every indexed language it has, as hreflang links (none when it has
 * only English): search engines then send Spanish readers to the Spanish page and the rest here.
 */
function alternates(english: StoryPath, origin: string): string {
  const langs = INDEXED.filter((l) => l !== "en" && TRANSLATED[`/${l}${english}`] !== undefined);
  if (!langs.length) return "";
  const link = (l: string, p: string) => `<link rel="alternate" hreflang="${l}" href="${origin}${p}">`;
  return [link("en", english), ...langs.map((l) => link(l, `/${l}${english}`)), link("x-default", english)].join("\n");
}

/** A translated story's page at its own address, or undefined when the story has none in that language. */
export function storyTranslationResponse(path: string, origin: string, donate?: Money["donate"]): Response | undefined {
  const at = path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
  const page = TRANSLATED[at];
  if (page === undefined) return undefined;
  const lang = at.split("/")[1] ?? "";
  const english = at.slice(lang.length + 1);
  let html = page.replaceAll("__ORIGIN__", origin).replace("</body>", `${storyBeacon(english)}</body>`);
  const story = STORIES.find((s) => s.path === english);
  const words = Object.entries(TRANSLATED_CARDS).find(([l]) => l === lang)?.[1]?.[english];
  if (story && words) html = withLd(html, { ...story, ...words, path: at }, origin, lang);
  if (indexed(lang)) html = html.replace("</head>", `${alternates(english, origin)}\n</head>`);
  html = withGive(html, donate, lang);
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=300",
      "content-security-policy": STORY_POLICY,
      ...(indexed(lang) ? {} : { "x-robots-tag": "noindex" }),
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
  const alt = alternates(path, origin);
  if (alt) html = html.replace("</head>", `${alt}\n</head>`);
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
