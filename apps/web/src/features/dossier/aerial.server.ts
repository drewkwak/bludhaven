// The city's aerial photograph tiles (lib/aerial), passed through this Worker and cached at the edge
// for a month: old flights never change. Only the shown years, zooms and the city's box can be asked
// for, so this is never an open proxy, and the page's CSP keeps images to this origin.
import { aerialUpstream } from "../../lib/aerial";

type Fetch = (
  url: string,
  init?: RequestInit & { cf?: { cacheTtl?: number; cacheEverything?: boolean } },
) => Promise<Response>;

const KEEP_S = 30 * 24 * 3600;

const fail = (status: number) =>
  new Response(null, { status, headers: { "cache-control": status === 404 ? "public, max-age=86400" : "no-store" } });

/** /aerial/<year>/<z>/<x>/<y>: one tile of that year's flight. */
export async function aerialResponse(path: string, fetcher: Fetch = fetch): Promise<Response> {
  const up = aerialUpstream(path);
  if (!up) return fail(404);
  const r = await fetcher(up, { cf: { cacheTtl: KEEP_S, cacheEverything: true } }).catch(() => undefined);
  const type = r?.headers.get("content-type") ?? "";
  // The city's tiles say application/octet-stream for some years: the bytes are PNG or JPEG either way.
  if (!r?.ok) return fail(r?.status === 404 ? 404 : 502);
  const body = await r.arrayBuffer();
  const sniffed = sniff(new Uint8Array(body, 0, Math.min(4, body.byteLength)));
  if (!sniffed && !type.startsWith("image/")) return fail(502);
  return new Response(body, {
    headers: { "content-type": sniffed ?? type, "cache-control": `public, max-age=${KEEP_S}, immutable` },
  });
}

function sniff(b: Uint8Array): string | undefined {
  if (b[0] === 0x89 && b[1] === 0x50) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
  return undefined;
}
