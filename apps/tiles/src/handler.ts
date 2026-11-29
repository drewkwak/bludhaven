// The tile handler, shared by the Worker (PMTiles on R2 behind Workers Cache, spike B's pick) and
// the local dev server (PMTiles in .data/bucket). The manifest's URL template is
//   tiles/<layer>.<hash8>/{z}/{x}/{y}.mvt  ->  reads pub/tiles/<layer>.<hash8>.pmtiles
import {
  Compression,
  SharedPromiseCache,
  findTile,
  zxyToTileId,
  type RangeResponse,
  type Source,
} from "pmtiles";

export const TILE_PATH =
  /^tiles\/([a-z0-9-]+\.[0-9a-f]{8})\/(\d{1,2})\/(\d+)\/(\d+)\.mvt$/;

export type ReadRange = (
  key: string,
  offset: number,
  length: number,
) => Promise<ArrayBuffer | undefined>;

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

/** The tile bytes as stored (tippecanoe writes gzipped MVT), and whether they are gzipped. */
export async function readTile(read: ReadRange, prefix: string, path: string) {
  const m = TILE_PATH.exec(path);
  if (!m) return undefined;
  const [, name, zs, xs, ys] = m;
  const z = Number(zs),
    x = Number(xs),
    y = Number(ys);
  const key = `${prefix}tiles/${name}.pmtiles`;
  let src = sources.get(key);
  if (!src) sources.set(key, (src = new RangeSource(read, key)));
  let header;
  try {
    header = await dirs.getHeader(src);
  } catch {
    return undefined;
  }
  if (z < header.minZoom || z > header.maxZoom)
    return { data: undefined, gzip: false };
  const id = zxyToTileId(z, x, y);
  let off = header.rootDirectoryOffset;
  let len = header.rootDirectoryLength;
  for (let depth = 0; depth <= 3; depth++) {
    const dir = await dirs.getDirectory(src, off, len, header);
    const e = findTile(dir, id);
    if (!e) return { data: undefined, gzip: false };
    if (e.runLength > 0) {
      const r = await src.getBytes(header.tileDataOffset + e.offset, e.length);
      return {
        data: r.data,
        gzip: header.tileCompression === Compression.Gzip,
      };
    }
    off = header.leafDirectoryOffset + e.offset;
    len = e.length;
  }
  return { data: undefined, gzip: false };
}

/** A Response for a tile path, or undefined when the path is not a tile. Empty tiles are 204. */
export async function tileResponse(
  read: ReadRange,
  prefix: string,
  path: string,
): Promise<Response | undefined> {
  const t = await readTile(read, prefix, path);
  if (!t) return undefined;
  const headers = new Headers({
    "content-type": "application/vnd.mapbox-vector-tile",
    "cache-control": "public, max-age=31536000, immutable",
    "access-control-allow-origin": "*",
  });
  if (!t.data) return new Response(null, { status: 204, headers });
  if (t.gzip) headers.set("content-encoding", "gzip");
  return new Response(t.data, {
    status: 200,
    headers,
    encodeBody: "manual",
  } as ResponseInit);
}
