// The map picture (features/poster) and the real-user vitals beacon (features/perf): the parts that
// are plain code. No network: tiles are encoded here, by hand, in the vector tile format.
import { describe, expect, test } from "bun:test";
import { decodeLayer } from "../src/features/poster/mvt";
import { drawPoster, litColor } from "../src/features/poster/draw";
import { parsePoster, posterBox, posterSrc, skyView, tileSet, worldX, worldY, type PosterParams } from "../src/features/poster/geometry";
import { parseBeacon, routeShape } from "../src/features/perf/shape";
import type { Frame } from "../src/lib/view";

// A minimal MVT encoder: one layer, polygon features with a string geo_id.
const varint = (n: number, out: number[]) => {
  while (n > 127) {
    out.push((n & 127) | 128);
    n = Math.floor(n / 128);
  }
  out.push(n);
};
const zz = (n: number) => (n << 1) ^ (n >> 31);
const field = (f: number, wire: number, out: number[]) => varint((f << 3) | wire, out);
const bytes = (f: number, b: number[], out: number[]) => {
  field(f, 2, out);
  varint(b.length, out);
  out.push(...b);
};
const packed = (f: number, xs: number[], out: number[]) => {
  const b: number[] = [];
  xs.forEach((x) => varint(x, b));
  bytes(f, b, out);
};
const utf8 = (s: string) => [...new TextEncoder().encode(s)];
function tile(name: string, feats: { id: string; ring: [number, number][] }[]): Uint8Array {
  const layer: number[] = [];
  bytes(1, utf8(name), layer);
  feats.forEach((f, i) => {
    const feat: number[] = [];
    packed(2, [0, i], feat);
    field(3, 0, feat);
    varint(3, feat);
    const g: number[] = [];
    let x = 0, y = 0;
    const [first, ...rest] = f.ring;
    g.push((1 << 3) | 1, zz(first![0] - x), zz(first![1] - y));
    [x, y] = first!;
    g.push((rest.length << 3) | 2);
    for (const [px, py] of rest) {
      g.push(zz(px - x), zz(py - y));
      [x, y] = [px, py];
    }
    g.push((1 << 3) | 7);
    packed(4, g, feat);
    bytes(2, feat, layer);
  });
  bytes(3, utf8("geo_id"), layer);
  feats.forEach((f) => {
    const v: number[] = [];
    bytes(1, utf8(f.id), v);
    bytes(4, v, layer);
  });
  field(5, 0, layer);
  varint(4096, layer);
  field(15, 0, layer);
  varint(2, layer);
  const out: number[] = [];
  const other: number[] = [];
  bytes(1, utf8("other"), other);
  bytes(3, other, out); // a layer to skip
  bytes(3, layer, out);
  return Uint8Array.from(out);
}

const square = (x: number, y: number, s: number): [number, number][] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];

test("decodeLayer reads rings and ids, and skips other layers", () => {
  const l = decodeLayer(tile("geo", [{ id: "A", ring: square(10, 20, 100) }, { id: "B", ring: square(-30, 4000, 300) }]), "geo")!;
  expect(l.extent).toBe(4096);
  expect(l.features.map((f) => f.id)).toEqual(["A", "B"]);
  expect([...l.features[0]!.rings[0]!]).toEqual([10, 20, 110, 20, 110, 120, 10, 120]);
  expect([...l.features[1]!.rings[0]!].slice(0, 2)).toEqual([-30, 4000]);
  expect(decodeLayer(tile("geo", []), "missing")).toBeUndefined();
});

const params: PosterParams = {
  z: 10.2, bounds: [-74.2556, 40.4961, -73.7, 40.9155], area: { path: "tiles/tract-2020.bff856e2", tz: 10 }, land: { path: "tiles/borough.da6edda4", tz: 10 },
  ids: "geo/tract-2020.ids.9c442a1f.json", cur: "cubes/rent/a.y2024.real-all.b9f7ebd9.bin", base: "cubes/rent/a.y2010.real-all.3c6fc936.bin",
  lens: "change", breaks: [-42, -22, -2, 2, 22, 42], boro: true,
};

test("the picture's URL round-trips, and anything else is refused", () => {
  const q = (s: string) => new URL(s, "http://x").searchParams;
  expect(parsePoster(q(posterSrc(params)))).toEqual(params);
  const bad = (patch: Record<string, string>) => {
    const u = new URL(posterSrc(params), "http://x");
    for (const [k, v] of Object.entries(patch)) u.searchParams.set(k, v);
    return parsePoster(u.searchParams);
  };
  expect(bad({ c: "../secrets.json" })).toBeUndefined();
  expect(bad({ a: "tiles/x/../../y@10" })).toBeUndefined();
  expect(bad({ z: "14" })).toBeUndefined();
  expect(bad({ lens: "x" })).toBeUndefined();
  expect(bad({ bb: "0,0,90,90" })).toBeUndefined();
});

test("tileSet picks MapLibre's tile zoom within the source's range", () => {
  const t = { url: "tiles/x.0123abcd/{z}/{x}/{y}.mvt", minzoom: 8, maxzoom: 9 };
  expect(tileSet(t, 10.2)).toEqual({ path: "tiles/x.0123abcd", tz: 9 });
  expect(tileSet({ ...t, maxzoom: 14 }, 10.2).tz).toBe(10);
});

test("the box covers the bounds on whole pixels, and offsets are Web Mercator", () => {
  const b = posterBox(params.bounds, 10.2);
  expect(Number.isInteger(b.x0) && Number.isInteger(b.w)).toBe(true);
  expect(b.x0).toBeLessThan(worldX(-74.2556, 10.2));
  expect(b.y0 + b.h).toBeGreaterThan(worldY(40.4961, 10.2));
  expect(worldX(0, 0)).toBe(256);
  expect(worldY(0, 0)).toBeCloseTo(256);
});

test("litColor darkens toward MapLibre's lighting and stays a color", () => {
  const c = litColor("#e0a24c");
  expect(c).toMatch(/^#[0-9a-f]{6}$/);
  expect(c).not.toBe("#e0a24c");
});

test("drawPoster groups areas by class and texture", () => {
  const ids = ["A", "B", "C", "D"];
  const area = (k: number, x: Partial<Frame["areas"][number]> = {}) => ({ value: 1, moe: 1, top: false, xw: false, change: 30, changeMoe: 1, clear: true, k, ...x });
  const frame: Frame = { ids, breaks: [], areas: [area(6), area(3, { clear: false }), area(-1, { change: null, top: true }), area(0)] };
  const tiles = [{ x: 301, y: 384, layer: decodeLayer(tile("geo", ids.map((id, i) => ({ id, ring: square(i * 500, 100, 400) }))), "geo")! }];
  const land = [{ x: 301, y: 384, layer: decodeLayer(tile("geo", [{ id: "36061", ring: square(0, 0, 4096) }]), "geo")! }];
  const svg = drawPoster({ z: 10.2, box: posterBox(params.bounds, 10.2), area: { tz: 10, tiles }, land: { tz: 10, tiles: land }, frame, lens: "change", boro: true });
  expect(svg.startsWith("<svg")).toBe(true);
  expect(svg).toContain('fill="url(#d)"'); // B: within its margin
  expect(svg).toContain('fill="url(#l)"'); // C: top-coded
  expect(svg).toContain('fill="url(#h)"'); // C: no estimate
  expect(svg.match(/<path id="a0_/g)).toHaveLength(4);
  expect(svg).toContain("stroke-dasharray");
});

test("the vitals beacon carries a route's shape, never its address", () => {
  expect(routeShape("/t/36005015900")).toBe("/t/:id");
  expect(routeShape("/b/1000010001")).toBe("/b/:id");
  expect(routeShape("/")).toBe("/");
  expect(routeShape("/places/")).toBe("/places");
  expect(routeShape("/somebody@example")).toBe("other");
  const ok = { p: "/t/:id", d: "desktop", m: [{ n: "LCP", v: 640, r: "good", t: "navigate" }] };
  expect(parseBeacon(ok)).toEqual(ok as never);
  expect(parseBeacon({ ...ok, p: "/t/36005015900" })).toBeUndefined();
  expect(parseBeacon({ ...ok, m: [{ n: "XSS", v: 1, r: "good", t: "navigate" }] })).toBeUndefined();
  expect(parseBeacon({ ...ok, m: [{ n: "LCP", v: -1, r: "good", t: "navigate" }] })).toBeUndefined();
});

test("decodeLayer reads only the asked-for layer, and layerExtent names a layer's extent alone", async () => {
  const { encodeTile } = await import("./helpers/mvt-encode");
  const { layerExtent } = await import("../src/features/poster/mvt");
  const sq = (x: number) => ({ type: 3 as const, props: { kind: `k${x}` }, parts: [[x, 0, x + 10, 0, x + 10, 10, x, 10]] });
  const b = encodeTile([
    { name: "buildings", features: [sq(0), sq(20), sq(40)] },
    { name: "roads", features: [{ type: 2, props: { kind: "minor_road", name: "Main" }, parts: [[0, 0, 100, 0]] }] },
    { name: "landuse", features: [sq(60)] },
  ], 512);
  expect(decodeLayer(b, "buildings", "kind")?.features.map((f) => f.id)).toEqual(["k0", "k20", "k40"]);
  expect(decodeLayer(b, "roads", "kind", ["name"])?.features[0]?.props).toEqual({ name: "Main" });
  expect(decodeLayer(b, "landuse", "kind")?.extent).toBe(512);
  expect(decodeLayer(b, "water", "kind")).toBeUndefined();
  expect(layerExtent(b, "buildings")).toBe(512);
  expect(layerExtent(b, "landuse")).toBe(512);
  expect(layerExtent(b, "water")).toBeUndefined();
});

describe("skyView", () => {
  test("keeps a position the picture can draw, without a turn or tilt", () => {
    const z = { zoom: 10.5, lat: 40.7, lon: -73.95 };
    const turned: { z: typeof z; pitch?: number; bearing?: number; q: string } = { z, pitch: 40, bearing: 20, q: "x" };
    expect(skyView(turned)).toEqual({ z, q: "x" });
  });
  test("sets aside a position zoomed in past the picture's range", () => {
    const far: { z?: { zoom: number; lat: number; lon: number } } = { z: { zoom: 12.1, lat: 40.6958, lon: -73.9747 } };
    expect(skyView(far)).toEqual({});
  });
});
