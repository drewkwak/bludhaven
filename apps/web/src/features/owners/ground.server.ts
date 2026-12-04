// GET /ground.svg?l=tiles/borough.<hash>@<z>: the borough ground (ground.ts) from published tiles.
// The tile path is hashed, so a picture never goes stale: immutable at the edge, and kept in the
// isolate too (workers.dev has no edge cache).
import { tileBytes } from "../poster/poster.server";
import { worldX, worldY } from "../poster/geometry";
import { decodeLayer } from "../poster/mvt";
import { drawGround, GROUND_BOUNDS, type GroundTile } from "./ground";
import { schemeParam } from "@bludhaven/ui/tokens/ink";

/** The ground's URL for the geo manifest's borough tiles, or null when there are none. */
export function groundSrc(t: { url: string; minzoom: number; maxzoom: number } | undefined): string | null {
  if (!t) return null;
  const z = Math.min(t.maxzoom, Math.max(t.minzoom, 10));
  return `/ground.svg?${new URLSearchParams({ l: `${t.url.replace(/\/\{z\}\/\{x\}\/\{y\}\.mvt$/, "")}@${z}` })}`;
}

const kept = new Map<string, string>();
const svg = (body: string) =>
  new Response(body, {
    headers: {
      "content-type": "image/svg+xml",
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  });

export async function groundResponse(req: Request): Promise<Response> {
  const m = /^(tiles\/[a-z0-9-]+\.[0-9a-z]+)@(\d{1,2})$/.exec(new URL(req.url).searchParams.get("l") ?? "");
  const z = Number(m?.[2]);
  if (!m || z < 6 || z > 12) return new Response("bad ground request", { status: 400 });
  const scheme = schemeParam(new URL(req.url).searchParams.get("th"));
  const key = `${m[0]}|${scheme ?? "auto"}`;
  const hit = kept.get(key);
  if (hit) return svg(hit);
  const [w, s, e, n] = GROUND_BOUNDS;
  const col = (lon: number) => Math.floor(worldX(lon, z) / 512),
    row = (lat: number) => Math.floor(worldY(lat, z) / 512);
  const jobs: Promise<GroundTile | undefined>[] = [];
  for (let x = col(w); x <= col(e); x++)
    for (let y = row(n); y <= row(s); y++)
      jobs.push(
        tileBytes(`${m[1]}/${z}/${x}/${y}.mvt`).then((b) => {
          const layer = b ? decodeLayer(b, "geo") : undefined;
          return layer ? { x, y, layer } : undefined;
        }),
      );
  try {
    const tiles = (await Promise.all(jobs)).filter((t): t is GroundTile => !!t);
    // Never keep a picture of nothing.
    if (!tiles.length) throw new Error("no borough tiles");
    const body = drawGround(tiles, z, scheme);
    kept.set(key, body);
    if (kept.size > 4) kept.delete(kept.keys().next().value!);
    return svg(body);
  } catch (err) {
    return new Response(String(err), { status: 502, headers: { "cache-control": "no-store" } });
  }
}
