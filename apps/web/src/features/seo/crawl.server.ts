// Serves /robots.txt, /sitemap.xml and /sitemaps/*.xml from the published files: tracts,
// neighborhoods and ZIPs from the place index, buildings and businesses from the pipeline's shard lists.
import { decodeDataset, decodeRoot, type DatasetManifest } from "@bludhaven/schema";
import { serverPubFetch } from "../../lib/pub.server";
import type { Places } from "../../lib/data";
import type { Site } from "./head";
import { day, robotsTxt, shardLocs, sitemapDir, sitemapIndex, SITEMAP_LOCALES, STATIC_PAGES, urlset, type BuildingShards, type Loc } from "./crawl";
import type { Locale } from "../../lib/i18n";
import { liveStories } from "../stories/list";
import { TRANSLATED_CARDS } from "../stories/translations";
import { BOARD_KEYS } from "../priority-streets/data.server";

/** A DOHMH restaurant id (CAMIS); DCWP ids ("BA-1234567-2022") are left out of the sitemaps. */
const CAMIS_RE = /^\d{5,10}$/;

async function json<T>(path: string): Promise<T | undefined> {
  const r = await serverPubFetch(path);
  return r.ok ? ((await r.json()) as T) : undefined;
}

async function datasets() {
  const raw = await json("manifest.json");
  if (!raw) return undefined;
  const root = decodeRoot(raw);
  const one = async (id: string): Promise<DatasetManifest | undefined> => {
    const e = root.datasets[id];
    const m = e ? await json(e.manifest) : undefined;
    return m ? decodeDataset(m) : undefined;
  };
  return { root, one };
}

/** A dataset's sitemap shard list (`files.sitemap`): buildings for /b pages, businesses for /biz pages. */
async function sitemapShards(m: DatasetManifest | undefined) {
  const prefix = m?.files?.sitemap;
  if (!prefix) return undefined;
  const idx = await json<BuildingShards>(`${prefix}index.json`);
  return idx?.v === 1 ? { prefix, idx } : undefined;
}

const xml = (body: string) =>
  new Response(body, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
const notFound = () => new Response("not found", { status: 404, headers: { "content-type": "text/plain" } });

/** The live stories with a page in a language: all of them in English, the translated ones elsewhere. */
const storiesIn = (l: Locale) => {
  const cards = TRANSLATED_CARDS[l];
  return liveStories().filter((st) => l === "en" || cards?.[st.path] !== undefined);
};

export async function crawlResponse(pathname: string, site: Site): Promise<Response | undefined> {
  if (pathname === "/robots.txt") {
    return new Response(robotsTxt(site), { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
  }
  if (pathname !== "/sitemap.xml" && !pathname.startsWith("/sitemaps/")) return undefined;
  const ds = await datasets();
  if (!ds) return notFound();
  const geoAt = day(ds.root.datasets.geo?.refreshed_at);
  const placesAt = day(ds.root.datasets.rent?.refreshed_at) ?? geoAt;
  const buildingsAt = day(ds.root.datasets.buildings?.refreshed_at);
  const bizAt = day(ds.root.datasets.businesses?.refreshed_at);
  if (pathname === "/sitemap.xml") {
    const [b, z] = await Promise.all([sitemapShards(await ds.one("buildings")), sitemapShards(await ds.one("businesses"))]);
    return xml(sitemapIndex(site, SITEMAP_LOCALES.flatMap((l) => {
      const dir = sitemapDir(l);
      return [
        { path: `${dir}pages.xml`, lastmod: day(ds.root.generated_at) },
        { path: `${dir}places.xml`, lastmod: placesAt },
        // A language lists the stories translated into it (an untranslated address redirects to English).
        ...(storiesIn(l).length ? [{ path: `${dir}stories.xml`, lastmod: storiesIn(l).map((st) => st.updated ?? st.date).sort().at(-1) }] : []),
        ...(b?.idx.shards.map((_, i) => ({ path: `${dir}buildings-${i + 1}.xml`, lastmod: buildingsAt })) ?? []),
        // Restaurant pages are indexed in English only (see businessSeo).
        ...(l === "en" ? (z?.idx.shards.map((_, i) => ({ path: `${dir}businesses-${i + 1}.xml`, lastmod: bizAt })) ?? []) : []),
      ];
    })));
  }
  // /sitemaps/pages.xml is English; /sitemaps/es/pages.xml the same pages in Spanish.
  const lm = /^\/sitemaps\/(?:([a-z]{2})\/)?([a-z0-9-]+\.xml)$/.exec(pathname);
  const locale = (lm?.[1] ?? "en") as Locale;
  if (!lm || (lm[1] === "en") || !SITEMAP_LOCALES.includes(locale)) return notFound();
  const file = lm[2]!;
  if (file === "pages.xml") {
    const boards = BOARD_KEYS.map((k) => `/priority-streets/${k}`);
    return xml(urlset(site, [...STATIC_PAGES, ...boards].map((path) => ({ path })), locale));
  }
  if (file === "stories.xml") {
    const list = storiesIn(locale);
    // Each page names its other languages itself (hreflang links in the story's head).
    return list.length ? xml(urlset(site, list.map((st) => ({ path: st.path, lastmod: st.updated ?? st.date })), locale, true)) : notFound();
  }
  if (file === "places.xml") {
    const p = (await ds.one("geo"))?.files?.places;
    const pl = p ? await json<Places>(p) : undefined;
    if (!pl) return notFound();
    const urls: Loc[] = [
      ...Object.keys(pl.nta).sort().map((id) => ({ path: `/n/${id}`, lastmod: placesAt })),
      ...Object.keys(pl.zip ?? {}).sort().map((id) => ({ path: `/z/${id}`, lastmod: placesAt })),
      ...Object.keys(pl.tract).sort().map((id) => ({ path: `/t/${id}`, lastmod: placesAt })),
    ];
    return xml(urlset(site, urls, locale));
  }
  const m = /^(buildings|businesses)-(\d{1,3})\.xml$/.exec(file);
  if (m) {
    const biz = m[1] === "businesses";
    if (biz && locale !== "en") return notFound();
    const b = await sitemapShards(await ds.one(m[1]!));
    const name = b?.idx.shards[Number(m[2]) - 1];
    if (!b || !name) return notFound();
    const r = await serverPubFetch(`${b.prefix}${name}`);
    if (!r.ok) return notFound();
    // Businesses: restaurants only (DOHMH CAMIS ids); license-only DCWP pages are noindex.
    const locs = shardLocs(await r.text(), biz ? CAMIS_RE : /^\d{10}$/, biz ? "/biz/" : "/b/", biz ? bizAt : buildingsAt);
    return xml(urlset(site, locs, locale, biz));
  }
  return notFound();
}
