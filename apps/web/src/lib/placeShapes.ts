// A place's tracts as SVG path data for small maps, read in the browser from the same tract tiles the
// live map draws (no new files). The tile zoom is the finest at which the place spans at most 2 × 2
// tiles; each tile is clipped to its own square, so the buffer two tiles share never draws twice and
// tract edges show no seams.
import { decodeLayer } from "../features/poster/mvt";
import { worldX, worldY } from "../features/poster/geometry";
import { pubFetch } from "./pub";

export interface Shapes {
  w: number;
  h: number;
  clips: { x: number; y: number; s: number }[];
  /** One entry per tract piece: which clip it sits in and its path, in the picture's pixels. */
  parts: { id: string; clip: number; d: string }[];
}

async function bytes(path: string): Promise<Uint8Array | undefined> {
  const r = await pubFetch(path).catch(() => undefined);
  if (!r || r.status !== 200) return undefined;
  const u = new Uint8Array(await r.arrayBuffer());
  if (u[0] !== 0x1f || u[1] !== 0x8b) return u;
  return new Uint8Array(
    await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(),
  );
}

/** The tile path without its template: "tiles/tract-2020.abc/{z}/{x}/{y}.mvt" → "tiles/tract-2020.abc". */
export const tileBase = (url: string) => url.replace(/\/\{z\}\/\{x\}\/\{y\}\.mvt$/, "").replace(/^.*?\/pub\//, "");

/** The finest tile zoom (within the source's) at which the box spans at most 2 × 2 tiles. */
export function tileZoom(bbox: readonly [number, number, number, number], minzoom: number, maxzoom: number): number {
  for (let z = Math.min(maxzoom, 13); z > minzoom; z--) {
    const nx = Math.floor(worldX(bbox[2], z) / 512) - Math.floor(worldX(bbox[0], z) / 512) + 1;
    const ny = Math.floor(worldY(bbox[1], z) / 512) - Math.floor(worldY(bbox[3], z) / 512) + 1;
    if (nx <= 2 && ny <= 2) return z;
  }
  return minzoom;
}

const memo = new Map<string, Promise<Shapes | null>>();

/** The tracts in `keep`, fitted into a box `w` pixels wide. */
export function placeShapes(
  tiles: { url: string; minzoom: number; maxzoom: number },
  bbox: readonly [number, number, number, number],
  keep: ReadonlySet<string>,
  w = 320,
): Promise<Shapes | null> {
  const key = `${tiles.url}|${bbox.join()}|${keep.size}|${w}`;
  let p = memo.get(key);
  if (!p) {
    p = build(tiles, bbox, keep, w);
    memo.set(key, p);
  }
  return p;
}

async function build(
  tiles: { url: string; minzoom: number; maxzoom: number },
  bbox: readonly [number, number, number, number],
  keep: ReadonlySet<string>,
  w: number,
): Promise<Shapes | null> {
  const tz = tileZoom(bbox, tiles.minzoom, tiles.maxzoom);
  const base = tileBase(tiles.url);
  const x0 = worldX(bbox[0], tz),
    x1 = worldX(bbox[2], tz),
    y0 = worldY(bbox[3], tz),
    y1 = worldY(bbox[1], tz);
  const k = w / Math.max(1, x1 - x0);
  const h = Math.max(1, Math.round((y1 - y0) * k));
  const jobs: Promise<{ x: number; y: number; layer: ReturnType<typeof decodeLayer> } | undefined>[] = [];
  for (let x = Math.floor(x0 / 512); x <= Math.floor(x1 / 512); x++)
    for (let y = Math.floor(y0 / 512); y <= Math.floor(y1 / 512); y++)
      jobs.push(
        bytes(`${base}/${tz}/${x}/${y}.mvt`).then((b) => (b ? { x, y, layer: decodeLayer(b, "geo") } : undefined)),
      );
  const got = (await Promise.all(jobs)).filter((t) => !!t?.layer);
  if (!got.length) return null;
  const clips: Shapes["clips"] = [];
  const parts: Shapes["parts"] = [];
  for (const t of got) {
    const layer = t!.layer!;
    const ox = (t!.x * 512 - x0) * k,
      oy = (t!.y * 512 - y0) * k,
      s = 512 * k,
      f = s / layer.extent;
    const clip = clips.push({ x: ox, y: oy, s }) - 1;
    for (const feat of layer.features) {
      if (!keep.has(feat.id)) continue;
      let d = "";
      for (const ring of feat.rings) {
        if (ring.length < 6) continue;
        let seg = "";
        for (let i = 0; i < ring.length; i += 2)
          seg += `${i ? "L" : "M"}${(ring[i]! * f + ox).toFixed(1)} ${(ring[i + 1]! * f + oy).toFixed(1)}`;
        d += seg + "Z";
      }
      if (d) parts.push({ id: feat.id, clip, d });
    }
  }
  return parts.length ? { w, h, clips, parts } : null;
}
