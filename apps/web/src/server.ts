// The web Worker. /pub/* is served from the R2 binding when one is configured (production);
// in development the Vite server serves the local bucket at /pub before requests get here.
// Tiles go to the tile Worker (TILES, behind Workers Cache) when it is bound, and the C5 API runs
// here on D1 (DB) so a search is one hop. Bindings come from `bun run setup` (C9).
import { createServerEntry, createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";
import { env } from "cloudflare:workers";
import { tileResponse } from "../../tiles/src/handler";
import { makeApp, type Db } from "../../api/src/app";
import { askStatus, handleAsk } from "./ask/handler";
import { crawlResponse } from "./features/seo/crawl.server";
import { siteFor } from "./features/seo/site.server";
import { applySecurityHeaders, makeNonce } from "./security";

export { AskLedger } from "./ask/ledger";

const start = createStartHandler(defaultStreamHandler);
const bindings = env as { PUB?: R2Bucket; TILES?: Fetcher; DB?: D1Database; OG?: Fetcher };
const bucket = () => bindings.PUB;
const d1 = (): Db => ({
  all: async <T,>(sql: string, params: unknown[]) => ((await bindings.DB!.prepare(sql).bind(...params).all<T>()).results ?? []) as T[],
});
let api: ReturnType<typeof makeApp> | undefined;

async function servePub(req: Request, path: string): Promise<Response | undefined> {
  const b = bucket();
  if (!b) return undefined;
  if (bindings.TILES && path.startsWith("tiles/")) return bindings.TILES.fetch(req);
  const tile = await tileResponse(async (k, offset, length) => (await b.get(k, { range: { offset, length } }))?.arrayBuffer(), "pub/", path);
  if (tile) return tile;
  const obj = await b.get(`pub/${path}`);
  if (!obj) return new Response("not found", { status: 404 });
  const hashed = /\.[0-9a-f]{8}\.[a-z]+$/.test(path) || path.startsWith("manifests/") || path.startsWith("profiles/") || path.startsWith("buildings/");
  return new Response(obj.body, {
    headers: {
      "content-type": obj.httpMetadata?.contentType ?? (path.endsWith(".json") ? "application/json" : "application/octet-stream"),
      "cache-control": hashed ? "public, max-age=31536000, immutable" : "public, max-age=60",
      etag: obj.httpEtag,
    },
  });
}

export default createServerEntry({
  async fetch(req) {
    const url = new URL(req.url);
    const nonce = makeNonce();
    const res = await route(req, url, nonce);
    // Development runs Vite's own inline scripts, so the policy applies to built Workers only.
    if (import.meta.env.DEV) return res;
    const html = (res.headers.get("content-type") ?? "").startsWith("text/html");
    const out = new Response(res.body, res);
    applySecurityHeaders(out.headers, { https: url.protocol === "https:", nonce: html ? nonce : undefined });
    return out;
  },
});

async function route(req: Request, url: URL, nonce: string): Promise<Response> {
  if (url.pathname === "/api/v1/ask" && req.method === "POST") return handleAsk(req);
  if (url.pathname === "/api/v1/ask/status") return askStatus();
  if (url.pathname.startsWith("/api/v1/") && bindings.DB) return (api ??= makeApp(d1)).fetch(req);
  if (url.pathname.startsWith("/pub/")) {
    const r = await servePub(req, url.pathname.slice(5));
    if (r) return r;
  }
  const site = siteFor(req.url);
  const crawl = await crawlResponse(url.pathname, site);
  if (crawl) return crawl;
  // Share images are drawn by the image Worker (OG, behind Workers Cache); without it, the default card.
  if (url.pathname.startsWith("/og/") && url.pathname !== "/og/default.png") {
    if (bindings.OG) return bindings.OG.fetch(req);
    return Response.redirect(new URL("/og/default.png", url).href, 302);
  }
  // The page's CSP nonce reaches the router as a request header (router.tsx). Set here, so a
  // client-sent x-bh-nonce is always replaced.
  const headers = new Headers(req.headers);
  headers.set("x-bh-nonce", nonce);
  const res = await start(new Request(req, { headers }));
  if (site.index) return res;
  // Staging and previews: nothing here is for search engines, whatever a page's tags say.
  const out = new Response(res.body, res);
  out.headers.set("x-robots-tag", "noindex");
  return out;
}
