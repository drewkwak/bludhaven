// The web Worker. /pub/* is served from the R2 binding when one is configured (production);
// in development the Vite server serves the local bucket at /pub before requests get here.
import { createServerEntry, createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";
import { env } from "cloudflare:workers";
import { tileResponse } from "../../tiles/src/handler";
import { askStatus, handleAsk } from "./ask/handler";

export { AskLedger } from "./ask/ledger";

const start = createStartHandler(defaultStreamHandler);
const bucket = () => (env as { PUB?: R2Bucket }).PUB;

async function servePub(req: Request, path: string): Promise<Response | undefined> {
  const b = bucket();
  if (!b) return undefined;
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
    if (url.pathname === "/api/v1/ask" && req.method === "POST") return handleAsk(req);
    if (url.pathname === "/api/v1/ask/status") return askStatus();
    if (url.pathname.startsWith("/pub/")) {
      const r = await servePub(req, url.pathname.slice(5));
      if (r) return r;
    }
    return start(req);
  },
});
