// A failed read of a tile archive is not remembered: the next request reads it again.
import { expect, test } from "bun:test";
import { readTile } from "../../tiles/src/handler";

/** A one-tile PMTiles v3 archive (z0, uncompressed), small enough to write by hand. */
function archive(): ArrayBuffer {
  const tile = [7, 8, 9];
  const root = [1, 0, 1, tile.length, 1];
  const buf = new ArrayBuffer(127 + root.length + tile.length);
  const v = new DataView(buf);
  new TextEncoder().encodeInto("PMTiles", new Uint8Array(buf));
  v.setUint8(7, 3);
  const u64 = (at: number, n: number) => v.setUint32(at, n, true);
  u64(8, 127);
  u64(16, root.length);
  u64(24, 127 + root.length);
  u64(40, 127 + root.length);
  u64(56, 127 + root.length);
  u64(64, tile.length);
  v.setUint8(97, 1);
  v.setUint8(98, 1);
  v.setUint8(99, 1);
  new Uint8Array(buf).set([...root, ...tile], 127);
  return buf;
}

test("a layer that failed to read once still serves its tiles", async () => {
  const bytes = archive();
  let fails = 2;
  const read = (_k: string, offset: number, length: number) =>
    Promise.resolve(fails-- > 0 ? undefined : bytes.slice(offset, offset + length));
  expect(await readTile(read, "retry/", "tiles/blocks.0123abcd/0/0/0.mvt")).toBeUndefined();
  const t = await readTile(read, "retry/", "tiles/blocks.0123abcd/0/0/0.mvt");
  expect([...new Uint8Array(t?.data ?? new ArrayBuffer(0))]).toEqual([7, 8, 9]);
});
