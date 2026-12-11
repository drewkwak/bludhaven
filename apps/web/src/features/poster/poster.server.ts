// GET /poster.svg: the map picture for one view, drawn from the published tiles and cubes and kept
// at the edge. Its URL names only hashed files, so a response never goes stale (immutable).
import { env } from "cloudflare:workers";
import { decodeCube } from "@bludhaven/schema";
import { readTile } from "../../../../tiles/src/handler";
import { serverPubFetch } from "../../lib/pub.server";
import { timedRead } from "../../lib/timing.server";
import { classify } from "../../lib/view";
import { drawPoster, type Tile } from "./draw";
import { parsePoster, posterBox, worldX, worldY, type TileSet } from "./geometry";
import { decodeLayer } from "./mvt";

async function gunzipIfNeeded(b: ArrayBuffer): Promise<Uint8Array> {
  const u = new Uint8Array(b);
  if (u[0] !== 0x1f || u[1] !== 0x8b) return u;
  return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
}

const rangeOf = (pub: R2Bucket) => (k: string, offset: number, length: number) =>
  timedRead(async () => {
    const b = await (await pub.get(k, { range: { offset, length } }))?.arrayBuffer();
    return b ? Object.assign(b, { size: b.byteLength }) : undefined;
  }, `${k.slice(4)}/${offset}`);

export async function tileBytes(path: string): Promise<Uint8Array | undefined> {
  const pub = (env as { PUB?: R2Bucket }).PUB;
  if (pub) {
    const t = await readTile(rangeOf(pub), "pub/", path);
    return t?.data ? gunzipIfNeeded(t.data) : undefined;
  }
  const r = await serverPubFetch(path);
  return r.status === 200 ? gunzipIfNeeded(await r.arrayBuffer()) : undefined;
}

/**
 * Starts reading what leads to a tile (the archive's header and its directories), not the tile:
 * the reads a drawing would make first once it knows which tiles it needs. Never fails.
 */
export function warmTile(path: string): void {
  const pub = (env as { PUB?: R2Bucket }).PUB;
  if (pub) readTile(rangeOf(pub), "pub/", path, true).catch(() => undefined);
}

/** Every tile at the set's zoom that touches the city's bounds. */
async function tilesOf(set: TileSet, bounds: readonly number[]): Promise<Tile[]> {
  const n = 2 ** set.tz;
  const col = (lon: number) => Math.floor(worldX(lon, set.tz) / 512);
  const row = (lat: number) => Math.floor(worldY(lat, set.tz) / 512);
  const jobs: Promise<Tile | undefined>[] = [];
  for (let x = Math.max(0, col(bounds[0]!)); x <= Math.min(n - 1, col(bounds[2]!)); x++)
    for (let y = Math.max(0, row(bounds[3]!)); y <= Math.min(n - 1, row(bounds[1]!)); y++)
      jobs.push(
        tileBytes(`${set.path}/${set.tz}/${x}/${y}.mvt`).then((b) => {
          const layer = b ? decodeLayer(b, "geo") : undefined;
          return layer ? { x, y, layer } : undefined;
        }),
      );
  return (await Promise.all(jobs)).filter((t): t is Tile => !!t);
}

async function pubOk(path: string) {
  const r = await serverPubFetch(path);
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r;
}

// The edge cache does nothing on workers.dev, so the isolate keeps the last few pictures too: most
// visits ask for the same one (the landing view).
const recent = new Map<string, string>();
const remember = (key: string, svg: string) => {
  recent.delete(key);
  recent.set(key, svg);
  if (recent.size > 6) recent.delete(recent.keys().next().value!);
};
const svgResponse = (svg: string) =>
  new Response(svg, { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" } });

export async function posterResponse(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const p = parsePoster(url.searchParams);
  if (!p) return new Response("bad poster request", { status: 400 });
  const cache = (globalThis.caches as unknown as { default?: Cache } | undefined)?.default;
  const kept = recent.get(url.search);
  if (kept) return svgResponse(kept);
  const hit = await cache?.match(req);
  if (hit) return hit;
  try {
    const [ids, cur, base, area, land] = await Promise.all([
      pubOk(p.ids).then((r) => r.json() as Promise<string[]>),
      pubOk(p.cur).then(async (r) => decodeCube(await r.arrayBuffer())),
      p.base ? pubOk(p.base).then(async (r) => decodeCube(await r.arrayBuffer())) : undefined,
      tilesOf(p.area, p.bounds),
      tilesOf(p.land, p.bounds),
    ]);
    // Never keep a picture of nothing: a missing tile set is an error, not an empty map.
    if (!area.length || !land.length) throw new Error("no tiles for this view");
    const frame = classify(p.lens, p.breaks, ids, cur, base);
    const svg = drawPoster({ z: p.z, box: posterBox(p.bounds, p.z), area: { tz: p.area.tz, tiles: area }, land: { tz: p.land.tz, tiles: land }, frame, lens: p.lens, boro: p.boro, ...(p.fade ? { fade: true } : {}), ...(p.neutral ? { neutral: true } : {}), ...(p.light ? { scheme: "light" as const } : {}) });
    remember(url.search, svg);
    const res = svgResponse(svg);
    if (cache) await cache.put(req, res.clone()).catch(() => undefined);
    return res;
  } catch (e) {
    return new Response(String(e), { status: 502, headers: { "cache-control": "no-store" } });
  }
}
