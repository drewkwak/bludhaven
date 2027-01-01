// Tells IndexNow engines (Bing, Yandex, Seznam, Naver) about the site's pages after a production
// deploy (deploy-workers.yml). It reads the live sitemaps, so it sends exactly what search engines
// are offered. Each run sends the core pages (pages.xml, stories.xml) and one slice of everything
// else, a different slice each day, so the whole site is announced over a cycle rather than
// a million URLs at once.
//
// Production deploys several times a day, and engines treat the same unchanged URLs sent again and
// again as noise. INDEXNOW_STATE names a small JSON file (kept between runs by the workflow's
// cache) that records the day and each core page's lastmod: later runs on the same day send only
// core pages that are new or changed, and the day's slice only once.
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

/** Every <url> in a urlset with its lastmod ("" when it has none). */
export function entries(xml: string): { url: string; lastmod: string }[] {
  return [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].flatMap((m) => {
    const body = m[1] ?? "";
    const url = locs(body)[0];
    return url ? [{ url, lastmod: /<lastmod>\s*([^<\s]+)\s*<\/lastmod>/.exec(body)?.[1] ?? "" }] : [];
  });
}

/** What earlier runs sent: the day (days since 1970, UTC) and each core URL's lastmod. */
export type SentState = { day: number; core: Record<string, string> };

/**
 * The URLs this run sends and the state to keep once they are accepted. A new day sends every core
 * page and the day's slice; a later run the same day sends only core pages that are new or changed.
 */
export function plan(
  prev: SentState | undefined,
  day: number,
  site: { core: { url: string; lastmod: string }[]; rest: string[]; per: number },
): { urls: string[]; next: SentState } {
  const next: SentState = { day, core: Object.fromEntries(site.core.map((e) => [e.url, e.lastmod])) };
  const sentToday = prev?.day === day ? prev.core : undefined;
  const changed = site.core.filter((e) => sentToday?.[e.url] !== e.lastmod).map((e) => e.url);
  const slice = sentToday ? [] : daySlice(site.rest, site.per, day);
  return { urls: [...new Set([...changed, ...slice])], next };
}

export function readState(text: string | undefined): SentState | undefined {
  let v: unknown;
  try {
    v = JSON.parse(text ?? "");
  } catch {
    return undefined;
  }
  if (typeof v !== "object" || v === null || !("day" in v) || !("core" in v)) return undefined;
  const day: unknown = v.day;
  const core: unknown = v.core;
  if (typeof day !== "number" || typeof core !== "object" || core === null) return undefined;
  const lastmods: Record<string, string> = {};
  for (const [url, lastmod] of Object.entries(core)) if (typeof lastmod === "string") lastmods[url] = lastmod;
  return { day, core: lastmods };
}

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

/** The live sitemaps: every core page with its lastmod, and every other URL. */
async function readSite(origin: string) {
  const children = englishSitemaps(locs(await text(`${origin}/sitemap.xml`)));
  const core: { url: string; lastmod: string }[] = [];
  const rest: string[] = [];
  for (const s of children) {
    const xml = await text(s);
    if (isCore(s)) core.push(...entries(xml));
    else rest.push(...locs(xml));
  }
  return { sitemaps: children.length, core, rest };
}

/** Sends the URLs; true when every request was taken. */
async function send(origin: string, key: string, urls: string[]) {
  let ok = true;
  for (const body of bodies(origin, key, urls)) {
    const r = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify(body),
    });
    // 200: the key is verified; 202: received, the key check is still pending.
    console.log(`${body.urlList.length} URLs: HTTP ${r.status}, ${statusText(r.status)}`);
    if (r.status !== 200 && r.status !== 202) ok = false;
  }
  return ok;
}

async function loadState(file: ReturnType<typeof Bun.file> | undefined) {
  return file && (await file.exists()) ? readState(await file.text()) : undefined;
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

  const site = await readSite(origin);
  const day = Math.floor(Date.now() / 86_400_000);
  const stateFile = process.env.INDEXNOW_STATE ? Bun.file(process.env.INDEXNOW_STATE) : undefined;
  const prev = await loadState(stateFile);
  const { urls, next } = plan(prev, day, { ...site, per });
  const slices = Math.max(1, Math.ceil(site.rest.length / per));
  const which = prev?.day === day ? "changed core pages only; today's slice already went out" : `slice ${day % slices} of ${slices}`;
  console.log(`${site.sitemaps} sitemaps, ${site.core.length} core + ${site.rest.length} other URLs; sending ${urls.length} (${which})`);
  if (dry) return;

  if (!(await send(origin, key, urls))) process.exit(1);
  if (stateFile) await Bun.write(stateFile, JSON.stringify(next));
}

if (import.meta.main) await main();
