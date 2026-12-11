// The tile handler, shared by the Worker (PMTiles on R2 behind Workers Cache, spike B's pick) and
// the local dev server (PMTiles in .data/bucket). The manifest's URL template is
//   tiles/<layer>.<hash8>/{z}/{x}/{y}.mvt  ->  reads pub/tiles/<layer>.<hash8>.pmtiles
import { Compression, SharedPromiseCache, findTile, zxyToTileId, type RangeResponse, type Source } from "pmtiles";

// `.map.mvt` asks for the live map's cut of a tile: only the layers it draws (MAP_LAYERS).
export const TILE_PATH = /^tiles\/([a-z0-9-]+\.[0-9a-f]{8})\/(\d{1,2})\/(\d+)\/(\d+)(\.map)?\.mvt$/;

export type ReadRange = (key: string, offset: number, length: number) => Promise<ArrayBuffer | undefined>;

class RangeSource implements Source {
  constructor(
    private read: ReadRange,
    private key: string,
  ) {}
  getKey() {
    return this.key;
  }
  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    const data = await this.read(this.key, offset, length);
    if (!data) throw new Error(`missing ${this.key}`);
    return { data };
  }
}

const dirs = new SharedPromiseCache(64);
const sources = new Map<string, RangeSource>();
/** Drops everything cached for one archive: its header, root and leaf directories. */
const forget = (key: string) => {
  for (const k of dirs.cache.keys()) if (k === key || k.startsWith(`${key}|`)) dirs.cache.delete(k);
};

/**
 * The tile bytes as stored (tippecanoe writes gzipped MVT), and whether they are gzipped. With
 * `dataless`, only the archive's header and the directories that lead to the tile are read (and
 * kept), not the tile: a reader that will soon ask for tiles there starts those reads early.
 */
export async function readTile(read: ReadRange, prefix: string, path: string, dataless = false) {
  const m = TILE_PATH.exec(path);
  if (!m) return undefined;
  const [, name, zs, xs, ys] = m;
  const z = Number(zs), x = Number(xs), y = Number(ys);
  const key = `${prefix}tiles/${name}.pmtiles`;
  let src = sources.get(key);
  if (!src) sources.set(key, (src = new RangeSource(read, key)));
  // A failed read is not kept: the cache would hold the rejection and every later tile of the
  // layer would miss for the life of the isolate. Forget it and try once more.
  const again = () => {
    forget(key);
    return dirs.getHeader(src);
  };
  const header = await dirs.getHeader(src).catch(again).catch(() => undefined);
  if (!header) {
    forget(key);
    return undefined;
  }
  if (z < header.minZoom || z > header.maxZoom) return { data: undefined, gzip: false };
  const id = zxyToTileId(z, x, y);
  let off = header.rootDirectoryOffset;
  let len = header.rootDirectoryLength;
  for (let depth = 0; depth <= 3; depth++) {
    const dir = await dirs.getDirectory(src, off, len, header).catch((e: unknown) => {
      forget(key);
      throw e;
    });
    const e = findTile(dir, id);
    if (!e) return { data: undefined, gzip: false };
    if (e.runLength > 0) {
      if (dataless) return { data: undefined, gzip: false };
      const r = await src.getBytes(header.tileDataOffset + e.offset, e.length);
      return { data: r.data, gzip: header.tileCompression === Compression.Gzip };
    }
    off = header.leafDirectoryOffset + e.offset;
    len = e.length;
  }
  return { data: undefined, gzip: false };
}

/**
 * The basemap layers the live map draws (packages/map RentMap: earth as the land beyond the city,
 * roads from zoom 11, station and park names from zoom 14), by the first tile zoom that carries
 * them, one zoom early so a parent tile shown while its children load already has them. A full
 * basemap tile is mostly land use, buildings and place names the live map never draws: at the
 * city-wide zoom it was 294 KB of which the map used 5, and a phone parsed all of it.
 */
export const MAP_LAYERS: Readonly<Record<string, number>> = { earth: 0, roads: 10, pois: 13 };

function varint(b: Uint8Array, i: number): [number, number] {
  let r = 0, mul = 1;
  for (;;) {
    const x = b[i++]!;
    r += (x & 127) * mul;
    if (x < 128) return [r, i];
    mul *= 128;
  }
}

/** The end of the field whose value starts at `i`, or -1 for a wire type MVT doesn't use. */
function skip(b: Uint8Array, wire: number, i: number): number {
  if (wire === 0) return varint(b, i)[1];
  if (wire === 2) { const [n, j] = varint(b, i); return j + n; }
  if (wire === 5) return i + 4;
  if (wire === 1) return i + 8;
  return -1;
}

/** A layer message's name (field 1). */
function layerName(b: Uint8Array): string | undefined {
  let i = 0;
  while (i < b.length) {
    const [key, j] = varint(b, i);
    if (key === 10) { const [n, k] = varint(b, j); return new TextDecoder().decode(b.subarray(k, k + n)); }
    i = skip(b, key & 7, j);
    if (i < 0) return undefined;
  }
  return undefined;
}

/**
 * An uncompressed MVT with only the layers `keep` says yes to, copied byte for byte (the tile
 * message is a list of layers, field 3, so dropping one is cutting its bytes out).
 */
export function cutLayers(raw: Uint8Array, keep: (name: string) => boolean): Uint8Array {
  const parts: Uint8Array[] = [];
  let i = 0, size = 0;
  while (i < raw.length) {
    const start = i;
    const [key, j] = varint(raw, i);
    const end = skip(raw, key & 7, j);
    if (end < 0 || end > raw.length) return raw;
    if (key === 26) {
      const [n, k] = varint(raw, j);
      const name = layerName(raw.subarray(k, k + n));
      if (name !== undefined && !keep(name)) { i = end; continue; }
    }
    parts.push(raw.subarray(start, end));
    size += end - start;
    i = end;
  }
  if (size === raw.length) return raw;
  const out = new Uint8Array(size);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

const pipe = async (data: ArrayBuffer | Uint8Array, t: CompressionStream | DecompressionStream) =>
  new Uint8Array(await new Response(new Blob([data as BlobPart]).stream().pipeThrough(t)).arrayBuffer());

/** The live map's cut of a basemap tile at zoom `z`, gzipped again when it came gzipped. */
export async function mapCut(data: ArrayBuffer, gzip: boolean, z: number): Promise<Uint8Array> {
  const raw = gzip ? await pipe(data, new DecompressionStream("gzip")) : new Uint8Array(data);
  const cut = cutLayers(raw, (name) => MAP_LAYERS[name] !== undefined && z >= MAP_LAYERS[name]);
  return gzip ? pipe(cut, new CompressionStream("gzip")) : cut;
}

/** A Response for a tile path, or undefined when the path is not a tile. Empty tiles are 204. */
export async function tileResponse(read: ReadRange, prefix: string, path: string): Promise<Response | undefined> {
  const t = await readTile(read, prefix, path);
  if (!t) return undefined;
  const headers = new Headers({
    "content-type": "application/vnd.mapbox-vector-tile",
    "cache-control": "public, max-age=31536000, immutable",
    "access-control-allow-origin": "*",
  });
  if (!t.data) return new Response(null, { status: 204, headers });
  if (t.gzip) headers.set("content-encoding", "gzip");
  const m = TILE_PATH.exec(path)!;
  const body = m[5] && m[1]!.startsWith("basemap.") ? await mapCut(t.data, t.gzip, Number(m[2])) : t.data;
  return new Response(body as BodyInit, { status: 200, headers, encodeBody: "manual" });
}
