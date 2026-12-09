// Head tags for every page: one title, one description, a canonical URL, Open Graph and Twitter
// cards, robots, and schema.org JSON-LD. Pure functions, so routes, tests and the sitemap agree.

import { BRAND_NAME } from "@bludhaven/ui/brand";
import { alternates, getLocale, isIndexed, localPath, ogLocale } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

export interface Site {
  /** The public origin, no trailing slash ("https://example.org"). */
  origin: string;
  /** False on staging and previews: every page is noindex. */
  index: boolean;
  /** Ownership-check meta tags that partner programs ask for (SITE_VERIFY), on every page. */
  verify?: { name: string; content: string }[];
  /** The public contact address: hello@ at SITE_ORIGIN's domain. Unset on staging and previews. */
  contact?: string;
}

export const SITE_NAME = BRAND_NAME;
/** The home page's own line: what the app is for, in the words the guide uses. */
export const homeTitle = () => m.seo_home_title();
export const homeDescription = () => m.seo_home_description();


export function siteFrom(e: { SITE_ORIGIN?: string; INDEXING?: string; SITE_VERIFY?: string }, requestUrl: string): Site {
  const set = (e.SITE_ORIGIN ?? "").trim().replace(/\/+$/, "");
  const origin = /^https?:\/\/[^/\s]+$/.test(set) ? set : new URL(requestUrl).origin;
  // Indexing needs both the switch and a configured origin, so a preview URL is never indexed.
  const verify = verifyTags(e.SITE_VERIFY);
  const contact = contactFor(origin === set ? set : "");
  return {
    origin,
    index: !!set && /^(1|on|true|yes)$/i.test((e.INDEXING ?? "").trim()),
    ...(verify.length ? { verify } : {}),
    ...(contact ? { contact } : {}),
  };
}

/** hello@ at a configured origin's domain (a leading www. dropped), or undefined for none or an IP. */
export function contactFor(origin: string): string | undefined {
  const host = /^https?:\/\/([^/:\s]+)$/.exec(origin)?.[1]?.toLowerCase().replace(/^www\./, "");
  return host && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) && !/^[\d.]+$/.test(host) ? `hello@${host}` : undefined;
}

/**
 * SITE_VERIFY: "name=token" pairs separated by spaces or commas, such as a search console's or an
 * affiliate network's ownership check. Kept in deployment config, not code; anything that is not a
 * plain name and token is ignored, since it is written into every page's head.
 */
export function verifyTags(v: string | undefined): { name: string; content: string }[] {
  return (v ?? "")
    .split(/[\s,]+/)
    .map((pair) => /^([a-z0-9-]{1,64})=([A-Za-z0-9_.:-]{1,128})$/i.exec(pair))
    .filter((m): m is RegExpExecArray => !!m)
    .map((m) => ({ name: m[1]!.toLowerCase(), content: m[2]! }));
}

/**
 * The ownership-check tags as raw HTML, written by the server as the very first thing in <head>.
 * Some verifiers read only the first meta tag; the charset only has to sit within the first 1024
 * bytes. verifyTags already limits names and tokens to plain characters, so nothing needs escaping.
 */
export function verifyMetaHtml(tags: { name: string; content: string }[]): string {
  return tags.map((t) => `<meta name="${t.name}" content="${t.content}" value="${t.content}">`).join("");
}

/** The site config from the root match (the root loader), wherever head() runs. */
export function siteOf(matches: readonly { loaderData?: unknown }[] | undefined): Site | undefined {
  const d = matches?.[0]?.loaderData as { site?: Site } | undefined;
  return d?.site;
}

/** Cuts at a word boundary and adds an ellipsis; search results show about 155 characters. */
export function clip(s: string, max = 155) {
  const t = s.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,;:.–-]+$/, "")}…`;
}

export interface PageSeo {
  /** Without the site name; it is appended. */
  title: string;
  description: string;
  /** Path and query of the canonical URL ("/b/1008350041"). */
  path: string;
  /** A path ("/og/b/1008350041.png") or absolute URL; the default card when absent. */
  image?: string;
  imageAlt?: string;
  type?: "website" | "article";
  /** schema.org JSON-LD, already serialized (see graph()), so it crosses a server function as a string. */
  ld?: string;
  /** A page that should not be indexed even in production (a missing lot, a filtered list). */
  noindex?: boolean;
  /**
   * A page indexed in English only. Its other languages stay open to readers but are noindex, and no
   * copy lists the others (hreflang), so a search engine sees one page, not a translated twin.
   */
  englishOnly?: boolean;
}

export const DEFAULT_IMAGE = "/og/default.png";
/**
 * Bumped when the share card's design changes. Apps keep a link preview's image by its URL for days
 * (iMessage, Slack, X), so a new design reaches links already shared only under a new URL.
 */
export const OG_VERSION = "4";
export const OG_SIZE = { width: 1200, height: 630 } as const;

const abs = (site: Site | undefined, p: string) => (/^https?:\/\//.test(p) ? p : `${site?.origin ?? ""}${p}`);

type Meta = { title: string } | { name: string; content: string } | { property: string; content: string };

/** schema.org nodes as one @graph, serialized; `<` is escaped so the JSON can never close its script tag. */
export const graph = (nodes: Record<string, unknown>[]) =>
  JSON.stringify({ "@context": "https://schema.org", "@graph": nodes }).replace(/</g, "\\u003c");

export function seoHead(site: Site | undefined, p: PageSeo) {
  const title = `${p.title} · ${SITE_NAME}`;
  const description = clip(p.description);
  const url = abs(site, localPath(p.path));
  const image = `${abs(site, p.image ?? DEFAULT_IMAGE)}?v=${OG_VERSION}`;
  const alt = p.imageAlt ?? p.title;
  const index = !!site?.index && !p.noindex && isIndexed() && !(p.englishOnly && getLocale() !== "en");
  const meta: Meta[] = [
    { title },
    { name: "description", content: description },
    { name: "robots", content: index ? "index, follow, max-image-preview:large" : "noindex, follow" },
    { property: "og:type", content: p.type ?? "website" },
    { property: "og:site_name", content: SITE_NAME },
    { property: "og:locale", content: ogLocale() },
    { property: "og:title", content: p.title },
    { property: "og:description", content: description },
    { property: "og:url", content: url },
    { property: "og:image", content: image },
    { property: "og:image:width", content: String(OG_SIZE.width) },
    { property: "og:image:height", content: String(OG_SIZE.height) },
    { property: "og:image:type", content: "image/png" },
    { property: "og:image:alt", content: alt },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: p.title },
    { name: "twitter:description", content: description },
    { name: "twitter:image", content: image },
    { name: "twitter:image:alt", content: alt },
  ];
  return {
    meta,
    links: [{ rel: "canonical", href: url }, ...(p.englishOnly ? [] : alternates(p.path, (x) => abs(site, x)))],
    ...(p.ld ? { scripts: [{ type: "application/ld+json", children: p.ld }] } : {}),
  };
}
