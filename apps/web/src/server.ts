// The web Worker. /pub/* is served from the R2 binding when one is configured (production);
// in development the Vite server serves the local bucket at /pub before requests get here.
// Tiles go to the tile Worker (TILES, behind Workers Cache) when it is bound, and the C5 API runs
// here on D1 (DB) so a search is one hop. Bindings come from `bun run setup` (C9).
import { createServerEntry, createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";
import { env } from "cloudflare:workers";
import { tileResponse } from "../../tiles/src/handler";
import { makeApp, type Db } from "../../api/src/app";
import { askStatus, handleAsk, handleStripe } from "./ask/handler";
import { PASS_PATH, passResponse } from "./ask/pass";
import { crawlResponse } from "./features/seo/crawl.server";
import { indexNowKeyResponse } from "./features/seo/indexnow";
import { siteFor } from "./features/seo/site.server";
import { verifyMetaHtml, verifyTags } from "./features/seo/head";
import { posterResponse } from "./features/poster/poster.server";
import { placeMapResponse } from "./features/dossier/stage/streetmap.server";
import { groundResponse } from "./features/owners/ground.server";
import { streetMapDrawing } from "./features/dossier/data.server";
import { vitalsResponse } from "./features/perf/field.server";
import { withTiming } from "./lib/timing.server";
import { immutablePub, serverPubFetch, setPubOrigin } from "./lib/pub.server";
import { eventsResponse } from "./features/analytics/log.server";
import { opsGate } from "./features/analytics/access.server";
import { reportHtml, type Report } from "./features/analytics/report";
import { applySecurityHeaders, makeNonce } from "./security";
import { storyAt, storyResponse, storySpanish, storyTranslationResponse } from "./features/stories/story.server";
import { GO_PATH, goResponse } from "./features/stories/go.server";
import { notServed, unmarked, unmarkScript } from "./features/seo/opened.server";
import { withPageStatus } from "./features/seo/status";
import { paintFirst } from "./lib/paintFirst";
import { unavailable } from "./lib/unavailable";
import { aerialResponse } from "./features/dossier/aerial.server";
import { AERIAL_PATH } from "./lib/aerial";
import { subwayResponse } from "./features/subway/live.server";
import { SUBWAY_LIVE_PATH } from "./lib/gtfsrt";
import { sponsorResponse } from "./features/money/money.server";
import { donateResponse } from "./features/money/donate.server";
import { moneyFrom } from "./features/money/config";
import { toSiteOrigin } from "./lib/siteOrigin";
import { shortLink } from "./features/analytics/from";
import { INTERNAL_PATH, internalResponse, isInternal, isRobot, markInternalPage } from "./lib/internal.server";
import { suggestResponse } from "./features/suggest/suggest.server";
import { inboxResponse } from "./features/suggest/admin.server";
import { VISITS_API, isVisitsPage, visitsApiResponse, visitsPageGate } from "./features/visits/visits.server";
import { INBOX_PATH } from "./features/suggest/admin";
import { SUGGEST_PATH } from "./features/suggest/shape";
import { confirmResponse, signupResponse, unsubscribeResponse } from "./features/mail/list.server";
import { CONFIRM_PATH, MAIL_PATH, UNSUBSCRIBE_PATH } from "./features/mail/shape";
import { mailOn } from "./features/mail/send.server";
import { letterOpsResponse } from "./features/letter/ops.server";
import { WATCH_OPS_PATH, watchOpsResponse } from "./features/watch/ops.server";
import { LETTER_OPS_PATH, letterCron } from "./features/letter/send.server";
import { alertsCron } from "./features/alerts/alerts.server";
import { paraglideMiddleware } from "./paraglide/server.js";
import "./lib/serverFnLocale";

export { AskLedger } from "./ask/ledger";
export { SuggestionInbox } from "./features/suggest/suggest.server";
export { MailList } from "./features/mail/list.server";

const start = createStartHandler(defaultStreamHandler);
const bindings = env as { PUB?: R2Bucket; TILES?: Fetcher; DB?: D1Database; OG?: Fetcher };
const bucket = () => bindings.PUB;
const d1 = (): Db => ({
  all: async <T,>(sql: string, params: unknown[]) => ((await bindings.DB!.prepare(sql).bind(...params).all<T>()).results ?? []),
});
let api: ReturnType<typeof makeApp> | undefined;

/**
 * A published file's content type. The extension wins for the types a page uses directly: an SVG
 * uploaded as application/octet-stream (some uploaders' default) would otherwise not draw at all.
 */
function pubType(path: string, stored: string | undefined) {
  if (path.endsWith(".svg")) return "image/svg+xml";
  if (path.endsWith(".json")) return "application/json";
  return stored ?? "application/octet-stream";
}

async function servePub(req: Request, path: string): Promise<Response | undefined> {
  const b = bucket();
  if (!b) return undefined;
  if (bindings.TILES && path.startsWith("tiles/")) return bindings.TILES.fetch(req);
  const tile = await tileResponse(async (k, offset, length) => (await b.get(k, { range: { offset, length } }))?.arrayBuffer(), "pub/", path);
  if (tile) return tile;
  // The root manifest comes through the server's own minute-long copy (lib/pub.server), not R2 each time.
  if (path === "manifest.json") {
    const r = await serverPubFetch(path);
    if (r.status === 404) return new Response("not found", { status: 404 });
    return new Response(r.body, { headers: { "content-type": "application/json", "cache-control": "public, max-age=60" } });
  }
  // A versioned JSON file comes through the data center's copy too: crawlers that run the page's
  // scripts ask for these hundreds of thousands of times a day, and R2 bills each read.
  if (path.endsWith(".json") && immutablePub(path)) {
    const r = await serverPubFetch(path);
    if (r.status === 404) return new Response("not found", { status: 404 });
    return new Response(r.body, { headers: { "content-type": "application/json", "cache-control": "public, max-age=31536000, immutable" } });
  }
  const obj = await b.get(`pub/${path}`);
  if (!obj) return new Response("not found", { status: 404 });
  const hashed = immutablePub(path);
  return new Response(obj.body, {
    headers: {
      "content-type": pubType(path, obj.httpMetadata?.contentType),
      "cache-control": hashed ? "public, max-age=31536000, immutable" : "public, max-age=60",
      etag: obj.httpEtag,
    },
  });
}

const ASSET_TYPES: Record<string, string> = { js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", woff2: "font/woff2", svg: "image/svg+xml", wasm: "application/wasm" };
async function oldAsset(name: string): Promise<Response> {
  const obj = /^[\w.-]+$/.test(name) ? await bucket()?.get(`app/assets/${name}`) : null;
  if (!obj) return new Response("not found", { status: 404, headers: { "cache-control": "no-store" } });
  return new Response(obj.body, { headers: { "content-type": ASSET_TYPES[name.split(".").pop()!] ?? "application/octet-stream", "cache-control": "public, max-age=31536000, immutable", etag: obj.httpEtag } });
}

/**
 * The private question report (ADR 0017), behind Cloudflare Access. The daily questions job writes
 * it to the bucket outside pub/, so nothing else serves it.
 */
async function opsResponse(req: Request, md: boolean): Promise<Response> {
  const denied = await opsGate(req);
  if (denied) return denied;
  // A static page with an inline style sheet and no script: its own policy, not the app's nonce one.
  const headers = { "cache-control": "private, no-store", "x-robots-tag": "noindex",
    "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" };
  const obj = await bucket()?.get(md ? "ops/questions/latest.md" : "ops/questions/latest.json");
  if (md) return new Response(obj ? obj.body : "No report yet.\n", { headers: { ...headers, "content-type": "text/markdown; charset=utf-8" } });
  const report = obj ? ((await obj.json()) as Report) : undefined;
  return new Response(reportHtml(report), { headers: { ...headers, "content-type": "text/html; charset=utf-8" } });
}

const entry = createServerEntry({
  async fetch(asked) {
    const opened = unmarked(asked);
    const req = opened ?? asked;
    const url = new URL(req.url);
    setPubOrigin(url.origin);
    const moved = toSiteOrigin(url, (env as { SITE_ORIGIN?: string }).SITE_ORIGIN);
    if (moved) return Response.redirect(moved, 301);
    // Production only: staging and previews are already closed to crawlers, and our tests run there.
    const shut = siteFor(req.url).index ? notServed(req, !!opened) : undefined;
    if (shut) return shut;
    // pier.nyc/ig, the Instagram bio link: the home page, marked so its first view counts as Instagram.
    const short = shortLink(url);
    if (short) return new Response(null, { status: 302, headers: { location: short, "cache-control": "no-store" } });
    const nonce = makeNonce();
    // A page for a record that does not exist is a 404 (features/seo/status).
    const res = withPageStatus(await route(req, url, nonce).catch((err) => unavailable(req, url, err)));
    // Development runs Vite's own inline scripts, so the policy applies to built Workers only.
    if (import.meta.env.DEV) return res;
    const page = (res.headers.get("content-type") ?? "").startsWith("text/html");
    const out = new Response(res.body, res);
    applySecurityHeaders(out.headers, { https: url.protocol === "https:", ...(page ? { nonce } : {}) });
    if (!page) return out;
    if (isInternal(req)) markInternalPage(out.headers);
    const verify = verifyMetaHtml(verifyTags((env as { SITE_VERIFY?: string }).SITE_VERIFY));
    const rw = paintFirst(new HTMLRewriter(), nonce);
    const first = (opened ? unmarkScript(nonce) : "") + verify;
    if (first) rw.on("head", { element: (head) => void head.prepend(first, { html: true }) });
    return rw.transform(out);
  },
});

/**
 * The Worker: the app's fetch (TanStack Start's entry keeps only fetch), and the Cron Triggers in
 * wrangler.jsonc: the weekly letter (features/letter/send.server) and the owner's visits alert
 * (features/alerts).
 */
export default {
  fetch: entry.fetch,
  async scheduled(event: ScheduledController) {
    const out = await letterCron(event.cron, event.scheduledTime);
    if (out !== undefined) console.log(JSON.stringify({ cron: event.cron, letter: out }));
    const alert = await alertsCron(event.cron, event.scheduledTime);
    if (alert !== undefined) console.log(JSON.stringify({ cron: event.cron, alert }));
  },
};

async function route(req: Request, url: URL, nonce: string): Promise<Response> {
  {
    if (url.pathname === "/api/v1/ask" && req.method === "POST") return handleAsk(req);
    if (url.pathname === "/api/v1/ask/status") return askStatus();
    if (url.pathname === PASS_PATH) return passResponse(req, url, env);
    if (url.pathname === INTERNAL_PATH && req.method === "GET") return internalResponse(req, url);
    // Our own visits and crawlers that run scripts never reach the counts (lib/internal.server).
    if ((url.pathname === "/api/v1/vitals" || url.pathname === "/api/v1/events") && req.method === "POST" && (isInternal(req) || isRobot(req))) {
      return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
    }
    if (url.pathname === "/api/v1/vitals" && req.method === "POST") return vitalsResponse(req);
    if (url.pathname === "/api/v1/events" && req.method === "POST") return eventsResponse(req);
    if (url.pathname === "/api/v1/sponsor" && req.method === "GET") return sponsorResponse();
    if (url.pathname === "/api/v1/donate" && req.method === "POST") return donateResponse(req, url);
    if (url.pathname === "/ops/questions" || url.pathname === "/ops/questions.md") return opsResponse(req, url.pathname.endsWith(".md"));
    if (url.pathname === SUGGEST_PATH && req.method === "POST") return suggestResponse(req);
    if (url.pathname === INBOX_PATH) return inboxResponse(req, url);
    if (url.pathname === MAIL_PATH && req.method === "POST") return signupResponse(req);
    if (url.pathname === CONFIRM_PATH && (req.method === "GET" || req.method === "POST")) return confirmResponse(req, url);
    if (url.pathname === UNSUBSCRIBE_PATH && (req.method === "GET" || req.method === "POST")) return unsubscribeResponse(req, url);
    if (url.pathname === LETTER_OPS_PATH && (req.method === "GET" || req.method === "POST")) return letterOpsResponse(req, url);
    if (url.pathname === WATCH_OPS_PATH && (req.method === "GET" || req.method === "POST")) return watchOpsResponse(req, url);
    if (url.pathname === VISITS_API) return visitsApiResponse(req, url);
    if (isVisitsPage(url.pathname)) {
      const gate = await visitsPageGate(req);
      if (gate) return gate;
    }
    if (url.pathname === "/api/v1/ask/pool/stripe" && req.method === "POST") return handleStripe(req);
    if (url.pathname.startsWith(`${AERIAL_PATH}/`) && req.method === "GET") return aerialResponse(url.pathname.slice(AERIAL_PATH.length));
    if (url.pathname.startsWith(`${SUBWAY_LIVE_PATH}/`) && req.method === "GET") return subwayResponse(url.pathname.slice(SUBWAY_LIVE_PATH.length), url.searchParams);
    if (url.pathname.startsWith("/api/v1/") && bindings.DB) return (api ??= makeApp(d1)).fetch(req);
    // A hashed file from an earlier build, asked for by a tab opened before the last deploy. Static
    // assets answer the current build's files before the Worker runs; every build's files are also
    // copied to the bucket (deploy-workers.yml), so an old tab's code-split chunk still loads.
    if (url.pathname.startsWith("/assets/")) return oldAsset(url.pathname.slice(8));
    if (url.pathname.startsWith("/pub/")) {
      const r = await servePub(req, url.pathname.slice(5));
      if (r) return r;
    }
    if (url.pathname === "/poster.svg") return posterResponse(req);
    // Our benchmark (scripts/perf/bench.ts) asks for each file read; nobody else gets the list.
    const trace = req.headers.get("x-pier-trace") === "1" && isInternal(req);
    if (url.pathname === "/streetmap.svg") return withTiming(() => streetMapDrawing(url.pathname + url.search), trace);
    if (url.pathname === "/placemap.svg") return withTiming(() => placeMapResponse(req), trace);
    if (url.pathname === "/ground.svg") return groundResponse(req);
    const site = siteFor(req.url);
    // The stories: hand-built pages with their own policy (features/stories).
    if (url.pathname === GO_PATH && req.method === "GET") return goResponse(url);
    const story = storyAt(url.pathname);
    if (story && (req.method === "GET" || req.method === "HEAD")) return storyResponse(story, site.origin, moneyFrom(env).donate, mailOn(env));
    const translated = req.method === "GET" || req.method === "HEAD" ? storyTranslationResponse(url.pathname, site.origin, moneyFrom(env).donate) : undefined;
    if (translated) return translated;
    const storyEs = storySpanish(url.pathname);
    if (storyEs) return Response.redirect(`${site.origin}${storyEs}`, 301);
    const crawl = await crawlResponse(url.pathname, site);
    if (crawl) return crawl;
    const indexNow = indexNowKeyResponse(url.pathname, (env as { INDEXNOW_KEY?: string }).INDEXNOW_KEY, site.index);
    if (indexNow) return indexNow;
    // Share images are drawn by the image Worker (OG, behind Workers Cache); without it, the default card.
    if (url.pathname.startsWith("/og/") && url.pathname !== "/og/default.png") {
      if (bindings.OG) return bindings.OG.fetch(req);
      return Response.redirect(new URL("/og/default.png", url).href, 302);
    }
    // The page's CSP nonce reaches the router as a request header (router.tsx). Set here, so a
    // client-sent x-bh-nonce is always replaced.
    const headers = new Headers(req.headers);
    headers.set("x-bh-nonce", nonce);
    // The page's language comes from its URL (/es/…); the middleware scopes it to this request so
    // concurrent requests never see each other's language (ADR 0037).
    const page = new Request(req, { headers });
    const res = await withTiming(() => paraglideMiddleware(page, () => start(page)), trace);
    if (site.index) return res;
    // Staging and previews: nothing here is for search engines, whatever a page's tags say.
    const out = new Response(res.body, res);
    out.headers.set("x-robots-tag", "noindex");
    return out;
  }
}
