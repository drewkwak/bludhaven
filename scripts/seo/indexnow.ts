// Tells IndexNow engines (Bing, Yandex, Seznam, Naver) about the site's pages after a production
// deploy (deploy-workers.yml). It reads the live sitemaps, so it sends exactly what search engines
// are offered. Each run sends the core pages (pages.xml, stories.xml) and one slice of everything
// else, a different slice each day, so the whole site is announced over a cycle rather than
// a million URLs at once.
//
//   SITE_ORIGIN=https://your.domain INDEXNOW_KEY=<key> bun scripts/seo/indexnow.ts [--dry-run]
//
// --dry-run reads the sitemaps and counts what it would send, without the key check or a request.
//
// INDEXNOW_PER_RUN caps the slice (default 10,000, one IndexNow request's limit).

export const ENDPOINT = "https://api.indexnow.org/indexnow";
/** One IndexNow request takes at most 10,000 URLs. */
export const BATCH = 10_000;
const KEY_RE = /^[A-Za-z0-9-]{8,128}$/;
/** Sitemaps sent in full every run: the hand-made pages and the stories. */
const CORE = /\/sitemaps\/(pages|stories)\.xml$/;

/** Every <loc> in a sitemap or a sitemap index, in order. */
export function locs(xml: string): string[] {
  return [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => (m[1] ?? "").replaceAll("&amp;", "&"));
}

/** English sitemaps only: the Spanish pages are linked from them (hreflang), and engines find them there. */
export const englishSitemaps = (children: string[]) => children.filter((u) => !/\/sitemaps\/[a-z]{2}\//.test(u));

export const isCore = (sitemap: string) => CORE.test(sitemap);

/** The day's slice of `all`: `per` URLs, moving on by `per` each day and wrapping at the end. */
export function daySlice(all: string[], per: number, day: number): string[] {
  if (all.length <= per) return all;
  const slices = Math.ceil(all.length / per);
  const start = (day % slices) * per;
  return all.slice(start, start + per);
}

/** IndexNow request bodies of at most BATCH URLs each, all on one host. */
export function bodies(origin: string, key: string, urls: string[]) {
  const host = new URL(origin).host;
  const out: { host: string; key: string; keyLocation: string; urlList: string[] }[] = [];
  for (let i = 0; i < urls.length; i += BATCH)
    out.push({ host, key, keyLocation: `${origin}/${key}.txt`, urlList: urls.slice(i, i + BATCH) });
  return out;
}

/** What an IndexNow status means (indexnow.org/documentation). */
export function statusText(code: number) {
  if (code === 200 || code === 202) return "accepted";
  if (code === 400) return "bad request";
  if (code === 403) return "key not valid (the key file is missing or does not match)";
  if (code === 422) return "URLs do not belong to the host, or the key does not match";
  if (code === 429) return "too many requests";
  return `HTTP ${code}`;
}

async function text(url: string) {
  const r = await fetch(url, { headers: { "user-agent": "PierInternal/1 (indexnow)" } });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.text();
}

async function main() {
  const origin = (process.env.SITE_ORIGIN ?? "").trim().replace(/\/+$/, "");
  const key = (process.env.INDEXNOW_KEY ?? "").trim();
  const per = Number(process.env.INDEXNOW_PER_RUN) || BATCH;
  const dry = process.argv.includes("--dry-run");
  if (!/^https:\/\/[^/\s]+$/.test(origin)) throw new Error("SITE_ORIGIN must be https://host with no path");
  if (!KEY_RE.test(key)) throw new Error("INDEXNOW_KEY must be 8 to 128 letters, digits or dashes");

  // The engines fetch the key file to check ownership; a missing one makes every request a 403.
  const served = dry ? key : (await text(`${origin}/${key}.txt`)).trim();
  if (served !== key)
    throw new Error(`${origin}/<key>.txt does not serve the key (is INDEXNOW_KEY set on the Worker?)`);

  const children = englishSitemaps(locs(await text(`${origin}/sitemap.xml`)));
  const core: string[] = [];
  const rest: string[] = [];
  for (const s of children) (isCore(s) ? core : rest).push(...locs(await text(s)));
  const day = Math.floor(Date.now() / 86_400_000);
  const slice = daySlice(rest, per, day);
  const urls = [...new Set([...core, ...slice])];
  console.log(
    `${children.length} sitemaps, ${core.length} core + ${rest.length} other URLs; sending ${urls.length} (slice ${day % Math.max(1, Math.ceil(rest.length / per))} of ${Math.ceil(rest.length / per)})`,
  );
  if (dry) return;

  let failed = false;
  for (const body of bodies(origin, key, urls)) {
    const r = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify(body),
    });
    console.log(`${body.urlList.length} URLs: ${statusText(r.status)}`);
    if (r.status !== 200 && r.status !== 202) failed = true;
  }
  if (failed) process.exit(1);
}

if (import.meta.main) await main();
