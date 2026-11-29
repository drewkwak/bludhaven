// robots.txt and the sitemaps. A sitemap holds at most 50,000 URLs, so building pages come in
// shards the pipeline lists (buildings `files.sitemap`), and the index points at every shard.
// Pure string builders here; crawl.server.ts reads the published files.
import type { Site } from "./head";

export const SITEMAP_MAX = 50_000;

/** Staging and previews disallow everything; production allows all but the API. */
export function robotsTxt(site: Site) {
  if (!site.index)
    return "# This deployment is not for search engines.\nUser-agent: *\nDisallow: /\n";
  return `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${site.origin}/sitemap.xml\n`;
}

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
/** W3C date (YYYY-MM-DD) from an ISO timestamp; undefined when unparseable. */
export const day = (iso: string | null | undefined) =>
  iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : undefined;

export interface Loc {
  path: string;
  lastmod?: string;
}

export function sitemapIndex(site: Site, maps: Loc[]) {
  const body = maps
    .map(
      (m) =>
        `<sitemap><loc>${esc(site.origin + m.path)}</loc>${m.lastmod ? `<lastmod>${m.lastmod}</lastmod>` : ""}</sitemap>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</sitemapindex>\n`;
}

export function urlset(site: Site, urls: Loc[]) {
  if (urls.length > SITEMAP_MAX)
    throw new Error(
      `a sitemap holds at most ${SITEMAP_MAX} URLs, got ${urls.length}`,
    );
  const body = urls
    .map(
      (u) =>
        `<url><loc>${esc(site.origin + u.path)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""}</url>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

/** The pages that are not entities: the map, the directory, the catalog and the changelog. */
export const STATIC_PAGES = [
  "/",
  "/places",
  "/catalog",
  "/changelog",
  "/privacy",
];

/** The pipeline's sitemap shard list for building pages (buildings `files.sitemap` + "index.json"). */
export interface BuildingShards {
  v: 1;
  /** Shard file names under the same prefix, in order: each a newline-separated list of BBLs. */
  shards: string[];
  lots: number;
}
