// Structured data for a story page, built from its stories.json entry so every story carries the
// same complete set whatever its page has: a NewsArticle (with the datasets it is based on, as
// Dataset items) and a BreadcrumbList (Pier › Stories › the story). A page may list its sources in
// its own JSON-LD block as "isBasedOn" (one URL or a list); that block is replaced by this one.
import type { StoryCard } from "./list";

const LD_RE = /<script type="application\/ld\+json">([\s\S]*?)<\/script>\s*/;

/** The source URLs a page's own JSON-LD names under "isBasedOn". */
export function pageSources(html: string): string[] {
  const m = LD_RE.exec(html);
  if (!m) return [];
  try {
    const parsed: unknown = JSON.parse(m[1] ?? "{}");
    const based: unknown =
      typeof parsed === "object" && parsed !== null && "isBasedOn" in parsed ? parsed.isBasedOn : undefined;
    let list: unknown[] = [];
    if (Array.isArray(based)) list = based;
    else if (based !== undefined) list = [based];
    return list.filter((u): u is string => typeof u === "string");
  } catch {
    return [];
  }
}

const publisher = (origin: string) => ({
  "@type": "Organization",
  "@id": `${origin}/#pier`,
  name: "Pier",
  url: `${origin}/`,
  logo: { "@type": "ImageObject", url: `${origin}/icon-512.png`, width: 512, height: 512 },
});

/** The page's JSON-LD graph. */
/** `page` is what the page itself says: its description and its language. */
export function storyLd(story: StoryCard, origin: string, sources: string[], page: { description: string; lang: string }) {
  const { description, lang } = page;
  const url = `${origin}${story.path}`;
  const prefix = lang === "en" ? "" : `/${lang}`;
  const image = [story.card, story.cover].map((p) => `${origin}${p}`);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "NewsArticle",
        "@id": `${url}#article`,
        mainEntityOfPage: url,
        url,
        headline: story.title.length > 110 ? `${story.title.slice(0, 109)}…` : story.title,
        description,
        image,
        datePublished: story.date,
        dateModified: story.updated ?? story.date,
        inLanguage: lang,
        isAccessibleForFree: true,
        author: { "@id": `${origin}/#pier` },
        publisher: publisher(origin),
        spatialCoverage: { "@type": "Place", name: story.place ? `${story.place}, New York City` : "New York City" },
        ...(sources.length
          ? { isBasedOn: sources.map((u) => ({ "@type": "Dataset", url: u, name: datasetName(u) })) }
          : {}),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Pier", item: `${origin}${prefix}/` },
          { "@type": "ListItem", position: 2, name: STORIES_WORD[lang] ?? "Stories", item: `${origin}${prefix}/stories` },
          { "@type": "ListItem", position: 3, name: story.title, item: url },
        ],
      },
    ],
  };
}

/** "Stories" in each language a story is translated into. */
const STORIES_WORD: Record<string, string> = { es: "Reportajes", "zh-hans": "报道", "zh-hant": "報道" };

/** A readable name for a source link: the publisher's portal and the dataset id. */
function datasetName(u: string): string {
  try {
    const { hostname, pathname } = new URL(u);
    const id = pathname.split("/").filter(Boolean).pop() ?? "";
    const where: Record<string, string> = {
      "data.cityofnewyork.us": "NYC Open Data",
      "data.ny.gov": "Open NY",
      "data.census.gov": "U.S. Census Bureau",
    };
    return `${where[hostname] ?? hostname} ${id}`.trim();
  } catch {
    return u;
  }
}

/**
 * The page with its own JSON-LD (if any) replaced by the full graph, placed before </head>. A
 * translated page passes its language and a card with its own words and address.
 */
export function withLd(html: string, story: StoryCard, origin: string, lang = "en"): string {
  const description = /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? story.dek;
  const ld = storyLd(story, origin, pageSources(html), { description: decode(description), lang });
  const json = JSON.stringify(ld).replaceAll("<", "\\u003c");
  return html.replace(LD_RE, "").replace("</head>", `<script type="application/ld+json">${json}</script>\n</head>`);
}

const decode = (s: string) =>
  s
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
