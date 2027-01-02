// robots.txt and the sitemaps. A sitemap holds at most 50,000 URLs, so building pages come in
// shards the pipeline lists (buildings `files.sitemap`), and the index points at every shard.
// Pure string builders here; crawl.server.ts reads the published files.
import { INDEXED, type Locale } from "../../lib/i18n";
import type { Site } from "./head";

export const SITEMAP_MAX = 50_000;

/**
 * Pages crawlers skip in every language. Comparisons are noindex and every pair is a page; the
 * start page with a query (/?z=, /?sel=, /?net=, /?layers=) is a map state, linked from every
 * building and business page. Crawling them renders millions of pages that are never indexed.
 */
const NOT_CRAWLED = ["/compare", "/?"];

/**
 * Crawlers asked to stay out: ranking tools, AI crawlers and indexes that send no visitors. They
 * were most of production's requests, and each page drawn for them is paid for. crawlers.server.ts
 * turns away the ones that don't read this. Applebot follows Googlebot's rules unless it is named.
 */
export const KEPT_OUT = [
  "Applebot", "Applebot-Extended", "AhrefsBot", "AhrefsSiteAudit", "SemrushBot", "DataForSeoBot", "DotBot", "MJ12bot", "SERankingBacklinksBot", "BLEXBot",
  "GPTBot", "OAI-SearchBot", "ClaudeBot", "Claude-SearchBot", "PerplexityBot", "CCBot", "Bytespider", "Amazonbot", "meta-externalagent", "meta-webindexer",
  "ExaSearchBot", "ExaSearchBot-Images", "ElevenlabsCrawler", "Reflectionbot", "RiverBot", "KeenableBot", "tphotobot", "PetalBot", "YandexBot", "Baiduspider",
];

/** Staging and previews disallow everything; production allows all but the API and NOT_CRAWLED. */
export function robotsTxt(site: Site) {
  if (!site.index) return "# This deployment is not for search engines.\nUser-agent: *\nDisallow: /\n";
  const prefixes = ["", ...INDEXED.filter((l) => l !== "en").map((l) => `/${l}`)];
  // A language's start page is both /es and /es/, so its query form is skipped under both.
  const paths = prefixes.flatMap((pre) => [...NOT_CRAWLED.map((p) => pre + p), ...(pre ? [`${pre}?`] : [])]);
  const skip = paths.map((p) => `Disallow: ${p}\n`).join("");
  const keptOut = KEPT_OUT.map((ua) => `User-agent: ${ua}\n`).join("");
  return `${keptOut}Disallow: /\n\nUser-agent: *\nAllow: /\nDisallow: /api/\n${skip}\nSitemap: ${site.origin}/sitemap.xml\n`;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** W3C date (YYYY-MM-DD) from an ISO timestamp; undefined when unparseable. */
export const day = (iso: string | null | undefined) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : undefined);

export interface Loc {
  path: string;
  lastmod?: string;
}

export function sitemapIndex(site: Site, maps: Loc[]) {
  const body = maps.map((m) => `<sitemap><loc>${esc(site.origin + m.path)}</loc>${m.lastmod ? `<lastmod>${m.lastmod}</lastmod>` : ""}</sitemap>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</sitemapindex>\n`;
}

/**
 * One sitemap of pages in one language. Each URL lists its copy in every indexed language
 * (hreflang, the same links the page's head carries), so search engines pair the copies even before
 * they crawl them. A language's sitemaps hold the same pages as English's, under its own prefix.
 */
export function urlset(site: Site, urls: Loc[], locale: Locale = "en", oneLanguage = false) {
  if (urls.length > SITEMAP_MAX) throw new Error(`a sitemap holds at most ${SITEMAP_MAX} URLs, got ${urls.length}`);
  const origin = esc(site.origin);
  // A page in one language only (a story) lists no other copies.
  const langs = SITEMAP_LOCALES.length > 1 && !oneLanguage ? [...SITEMAP_LOCALES.map((l) => [l, l] as const), ["x-default", "en"] as const] : [];
  const body = urls
    .map((u) => {
      const p = /[&<>"]/.test(u.path) ? esc(u.path) : u.path;
      let alt = "";
      for (const [tag, l] of langs) alt += `<xhtml:link rel="alternate" hreflang="${tag}" href="${origin}${prefixed(l, p)}"/>`;
      return `<url><loc>${origin}${prefixed(locale, p)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""}${alt}</url>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${body}\n</urlset>\n`;
}

/**
 * A page path in a language, as localPath writes it ("/b/1" -> "/es/b/1"), without the router's URL
 * parsing: a building shard holds 45,000 paths. A test holds the two to the same answer.
 */
export const prefixed = (l: Locale, path: string) => (l === "en" ? path : `/${l}${path}`);

/** The sitemap folder of each indexed language: English at /sitemaps/, the rest at /sitemaps/{locale}/. */
export const sitemapDir = (l: Locale) => (l === "en" ? "/sitemaps/" : `/sitemaps/${l}/`);
export const SITEMAP_LOCALES: readonly Locale[] = INDEXED;

/** The pages that are not entities: the map, the directory, the benefits checkup, the restaurant grades guide, the Streets Plan priority streets, the stories, the catalog and the privacy note. */
export const STATIC_PAGES = ["/", "/benefits", "/restaurant-grades", "/rent-stabilized", "/building-violations", "/tenant-help", "/priority-streets", "/places", "/stories", "/catalog", "/privacy", "/accessibility", "/donate"];

/**
 * A sitemap shard's pages: one id a line, optionally followed by a tab and that page's last-changed
 * day (building shards since Dec 2026). A line without one takes the dataset's date.
 */
export function shardLocs(text: string, ok: RegExp, prefix: string, fallback: string | undefined): Loc[] {
  const out: Loc[] = [];
  for (const line of text.split("\n")) {
    const [id = "", at] = line.split("\t");
    if (!ok.test(id)) continue;
    const lastmod = at && /^\d{4}-\d{2}-\d{2}$/.test(at) ? at : fallback;
    out.push(lastmod ? { path: `${prefix}${id}`, lastmod } : { path: `${prefix}${id}` });
  }
  return out;
}

/** The pipeline's sitemap shard list for building and business pages (`files.sitemap` + "index.json"). */
export interface BuildingShards {
  v: 1;
  /** Shard file names under the same prefix, in order: each a newline-separated list of BBLs or business ids. */
  shards: string[];
  lots: number;
}
