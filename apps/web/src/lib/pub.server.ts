// Server-side reads of published files: the R2 binding in production, or PUB_ORIGIN (the dev
// server, which serves the local bucket) in development.
import { env } from "cloudflare:workers";
import { timedRead } from "./timing.server";

export async function serverPubFetch(path: string): Promise<Response> {
  const e = env as { PUB?: R2Bucket; PUB_ORIGIN?: string };
  if (e.PUB) {
    // Read whole, so the timing covers the transfer and not only the first byte. Callers read
    // every file whole anyway.
    const body = await timedRead(async () => {
      const o = await e.PUB!.get(`pub/${path}`);
      return o ? Object.assign(await o.arrayBuffer(), { size: o.size }) : null;
    });
    return body ? new Response(body) : new Response(null, { status: 404 });
  }
  return timedRead(async () => {
    const r = await fetch(
      `${e.PUB_ORIGIN || "http://localhost:5180"}/pub/${path}`,
    );
    const b = await r.arrayBuffer();
    return Object.assign(new Response(b, r), { size: b.byteLength });
  });
}

/** Thrown when a published file is not there yet (an empty bucket before the first publish). */
export class NotPublished extends Error {
  constructor(readonly path: string) {
    super(`${path} is not published yet`);
  }
}

/** A published JSON file, or NotPublished when it is missing or empty. */
export async function serverPubJson(path: string): Promise<unknown> {
  const r = await serverPubFetch(path);
  if (r.status === 404) throw new NotPublished(path);
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  const text = await r.text();
  if (!text.trim()) throw new NotPublished(path);
  return JSON.parse(text);
}
