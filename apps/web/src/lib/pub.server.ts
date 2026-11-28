// Server-side reads of published files: the R2 binding in production, or PUB_ORIGIN (the dev
// server, which serves the local bucket) in development.
import { env } from "cloudflare:workers";

export async function serverPubFetch(path: string): Promise<Response> {
  const e = env as { PUB?: R2Bucket; PUB_ORIGIN?: string };
  if (e.PUB) {
    const o = await e.PUB.get(`pub/${path}`);
    return o ? new Response(o.body) : new Response(null, { status: 404 });
  }
  return fetch(`${e.PUB_ORIGIN || "http://localhost:5180"}/pub/${path}`);
}
