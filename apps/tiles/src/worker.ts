// The tile Worker: PMTiles on R2, each tile kept in Workers Cache (spike B, decided Nov 28).
// Bucket and routes come from the gitignored Wrangler config that `bun run setup` writes (C9).
import { tileResponse } from "./handler";

interface Env {
  PUB: R2Bucket;
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(req.url);
    const path = url.pathname.replace(/^\/(pub\/)?/, "");
    const cache = (caches as unknown as { default: Cache }).default;
    const hit = await cache.match(req);
    if (hit) return hit;
    const res = await tileResponse(
      async (key, offset, length) => (await env.PUB.get(key, { range: { offset, length } }))?.arrayBuffer(),
      "pub/",
      path,
    );
    if (!res) return new Response("not found", { status: 404 });
    ctx.waitUntil(cache.put(req, res.clone()));
    return res;
  },
};
