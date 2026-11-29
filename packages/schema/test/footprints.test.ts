import { expect, test } from "bun:test";
import { decodeRing, encodeRing, footCellKey, footCellOf, footXY, FOOT_CELL_M } from "../src/footprints";

test("a ring survives encoding to within half a decimetre, without its closing vertex", () => {
  const [x, y] = footXY(-73.9421212, 40.6862085);
  const c = footCellOf(x, y);
  const ring: [number, number][] = [
    [x, y],
    [x + 6.04, y + 0.02],
    [x + 6.1, y + 13.33],
    [x - 0.01, y + 13.3],
    [x, y],
  ];
  const back = decodeRing(encodeRing(ring, c), c);
  expect(back.length).toBe(4);
  back.forEach((p, i) => {
    expect(Math.abs(p[0] - ring[i]![0])).toBeLessThan(0.051);
    expect(Math.abs(p[1] - ring[i]![1])).toBeLessThan(0.051);
  });
});

test("vertices that round onto the one before are dropped", () => {
  const c: [number, number] = [0, 0];
  expect(
    encodeRing(
      [
        [1, 1],
        [1.01, 1.01],
        [2, 1],
        [2, 2],
      ],
      c,
    ),
  ).toEqual([10, 10, 10, 0, 0, 10]);
});

test("cells tile the city from a south-west origin, so every key is two non-negative integers", () => {
  for (const [lon, lat] of [
    [-74.2591, 40.4774],
    [-73.7004, 40.9176],
  ] as const) {
    const [ix, iy] = footCellOf(...footXY(lon, lat));
    expect(ix).toBeGreaterThanOrEqual(0);
    expect(iy).toBeGreaterThanOrEqual(0);
    expect(footCellKey(ix, iy)).toMatch(/^\d+_\d+$/);
  }
  expect(footCellOf(FOOT_CELL_M - 0.01, FOOT_CELL_M)).toEqual([0, 1]);
});
