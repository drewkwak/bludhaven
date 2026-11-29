// A minimal PMTiles v3 writer for the end-to-end fixture: a handful of tiles, one root directory,
// no leaf directories. Tile bytes are copied as stored (tippecanoe writes gzipped MVT).
// Spec: https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md
import { zxyToTileId, type Header } from "pmtiles";

function varints(values: number[]) {
  const out: number[] = [];
  for (let v of values) {
    while (v >= 0x80) {
      out.push((v % 0x80) | 0x80);
      v = Math.floor(v / 0x80);
    }
    out.push(v);
  }
  return out;
}

interface Entry {
  tileId: number;
  offset: number;
  length: number;
}

function directory(entries: Entry[]) {
  const ids: number[] = [],
    runs: number[] = [],
    lens: number[] = [],
    offs: number[] = [];
  let lastId = 0;
  entries.forEach((e, i) => {
    ids.push(e.tileId - lastId);
    lastId = e.tileId;
    runs.push(1);
    lens.push(e.length);
    const prev = entries[i - 1];
    offs.push(
      prev && e.offset === prev.offset + prev.length ? 0 : e.offset + 1,
    );
  });
  return new Uint8Array(
    varints([entries.length, ...ids, ...runs, ...lens, ...offs]),
  );
}

/** A PMTiles archive with exactly `tiles`, keeping the source header's zooms, bounds and types. */
export function writePmtiles(
  src: Header,
  metadata: unknown,
  tiles: { z: number; x: number; y: number; data: Uint8Array }[],
) {
  const sorted = tiles
    .map((t) => ({ ...t, tileId: zxyToTileId(t.z, t.x, t.y) }))
    .sort((a, b) => a.tileId - b.tileId);
  const entries: Entry[] = [];
  let off = 0;
  for (const t of sorted) {
    entries.push({ tileId: t.tileId, offset: off, length: t.data.byteLength });
    off += t.data.byteLength;
  }
  const root = directory(entries);
  const meta = new TextEncoder().encode(JSON.stringify(metadata ?? {}));
  const HEADER = 127;
  const rootOff = HEADER,
    metaOff = rootOff + root.byteLength,
    dataOff = metaOff + meta.byteLength;
  const out = new Uint8Array(dataOff + off);
  const v = new DataView(out.buffer);
  out.set(new TextEncoder().encode("PMTiles"), 0);
  v.setUint8(7, 3);
  const u64 = (at: number, n: number) => v.setBigUint64(at, BigInt(n), true);
  u64(8, rootOff);
  u64(16, root.byteLength);
  u64(24, metaOff);
  u64(32, meta.byteLength);
  u64(40, dataOff + off);
  u64(48, 0);
  u64(56, dataOff);
  u64(64, off);
  u64(72, entries.length);
  u64(80, entries.length);
  u64(88, entries.length);
  v.setUint8(96, 1); // clustered
  v.setUint8(97, 1); // internal compression: none
  v.setUint8(98, src.tileCompression);
  v.setUint8(99, src.tileType);
  v.setUint8(100, src.minZoom);
  v.setUint8(101, src.maxZoom);
  const e7 = (at: number, deg: number) =>
    v.setInt32(at, Math.round(deg * 1e7), true);
  e7(102, src.minLon);
  e7(106, src.minLat);
  e7(110, src.maxLon);
  e7(114, src.maxLat);
  v.setUint8(118, src.centerZoom);
  e7(119, src.centerLon);
  e7(123, src.centerLat);
  out.set(root, rootOff);
  out.set(meta, metaOff);
  let at = dataOff;
  for (const t of sorted) {
    out.set(t.data, at);
    at += t.data.byteLength;
  }
  return out;
}
