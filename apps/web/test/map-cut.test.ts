// The live map's cut of a basemap tile keeps only the layers it draws, byte for byte.
import { describe, expect, test } from "bun:test";
import { cutLayers, mapCut, MAP_LAYERS, TILE_PATH } from "../../tiles/src/handler";

const varint = (n: number) => {
  const out: number[] = [];
  while (n > 127) {
    out.push((n & 127) | 128);
    n = Math.floor(n / 128);
  }
  out.push(n);
  return out;
};
const bytes = (s: string) => [...new TextEncoder().encode(s)];
/** A layer message: name (field 1), one opaque feature (field 2), version (field 15). */
const layer = (name: string, pad = 3) => {
  const feature = Array.from({ length: pad }, () => 8);
  const body = [10, ...varint(name.length), ...bytes(name), 18, ...varint(feature.length), ...feature, 120, 2];
  return [26, ...varint(body.length), ...body];
};
const tile = (...names: string[]) => new Uint8Array(names.flatMap((n, i) => layer(n, 3 + i * 200)));

describe("cutLayers", () => {
  test("drops the layers keep refuses and leaves the rest untouched", () => {
    const t = tile("earth", "landuse", "roads", "buildings");
    const cut = cutLayers(t, (n) => n === "earth" || n === "roads");
    expect([...cut]).toEqual([...tile("earth"), ...layer("roads", 3 + 2 * 200)]);
  });
  test("keeping everything returns the same bytes", () => {
    const t = tile("earth", "roads");
    expect(cutLayers(t, () => true)).toBe(t);
  });
  test("garbage comes back as it was", () => {
    const t = new Uint8Array([26, 200, 200, 200, 1]);
    expect(cutLayers(t, () => false)).toBe(t);
  });
});

describe("mapCut", () => {
  test("by zoom: roads from 10, pois from 13, never land use", async () => {
    const t = tile("earth", "roads", "pois", "landuse");
    const names = async (z: number) => {
      const out = await mapCut(t.buffer as ArrayBuffer, false, z);
      return ["earth", "roads", "pois", "landuse"].filter((n) => cutLayers(out, (x) => x !== n).length < out.length);
    };
    expect(await names(9)).toEqual(["earth"]);
    expect(await names(10)).toEqual(["earth", "roads"]);
    expect(await names(14)).toEqual(["earth", "roads", "pois"]);
    expect(MAP_LAYERS.landuse).toBeUndefined();
  });
  test("a gzipped tile comes back gzipped", async () => {
    const t = tile("earth", "landuse");
    const gz = new Uint8Array(
      await new Response(new Blob([t]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer(),
    );
    const out = await mapCut(gz.buffer as ArrayBuffer, true, 9);
    const raw = new Uint8Array(
      await new Response(new Blob([out as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(),
    );
    expect([...raw]).toEqual([...tile("earth")]);
  });
});

test("the .map suffix is a tile path, and the plain one still is", () => {
  expect(TILE_PATH.exec("tiles/basemap.e1faa464/9/150/192.map.mvt")?.slice(1, 6)).toEqual([
    "basemap.e1faa464",
    "9",
    "150",
    "192",
    ".map",
  ]);
  expect(TILE_PATH.exec("tiles/basemap.e1faa464/9/150/192.mvt")?.[5]).toBeUndefined();
});
