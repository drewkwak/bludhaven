// The tile Worker: PMTiles on R2 by byte range. Workers Cache (wrangler "cache") keeps each tile in
// front of this code, so a hit never runs it (spike B, decided Nov 28). The app Worker reaches it
// through a service binding at /pub/tiles/...; it also answers directly at /tiles/...
// Bucket and name come from the gitignored Wrangler config that `bun run setup` writes (C9).
import { tileResponse } from "./handler";

interface Env {
  PUB: R2Bucket;
}

export default {
  async fetch(req: Request, env: Env) {
    if (req.method !== "GET" && req.method !== "HEAD")
      return new Response("method not allowed", { status: 405 });
    const path = new URL(req.url).pathname.replace(/^\/(pub\/)?/, "");
    const res = await tileResponse(
      async (key, offset, length) =>
        (await env.PUB.get(key, { range: { offset, length } }))?.arrayBuffer(),
      "pub/",
      path,
    );
    return (
      res ??
      new Response("not found", {
        status: 404,
        headers: { "cache-control": "no-store" },
      })
    );
  },
};
