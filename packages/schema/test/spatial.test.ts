import { describe, expect, test } from "bun:test";
import { areaKey, areasNear, splitAreas } from "../src/areas";
import { decodeRing, encodeRing, footCellKey, footCellOf, footXY, FOOT_CELL_M, type FootCell } from "../src/footprints";
import { decodeRing as decodeFloodRing, encodeRing as encodeFloodRing, floodCellCorner, floodCellOf, floodCellsIn } from "../src/floodmap";
import { briefOf, lotSunCells, lotSunOf } from "../src/lotsun";

const metres = ([x1, y1]: readonly [number, number], [x2, y2]: readonly [number, number]) =>
  Math.hypot((x2 - x1) * 111_320 * Math.cos((40.7 * Math.PI) / 180), (y2 - y1) * 111_320);

describe("area files", () => {
  test("a point's own cell is among the cells near it", () => {
    expect(areasNear(-73.9857, 40.7484, 500)).toContain(areaKey(-73.9857, 40.7484));
  });

  test("the file of an address's cell holds every row within reach of it", () => {
    let s = 7;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const rows = Array.from({ length: 3000 }, (_, i) => ({
      i,
      p: [-74.25 + rnd() * 0.55, 40.5 + rnd() * 0.41] as const,
    }));
    const reach = 2000;
    const files = splitAreas(rows, (r) => r.p, reach);
    for (let n = 0; n < 200; n++) {
      const q = [-74.2 + rnd() * 0.45, 40.55 + rnd() * 0.33] as const;
      const want = rows.filter((r) => metres(q, r.p) <= reach).map((r) => r.i);
      const got = new Set((files.get(areaKey(q[0], q[1]))?.rows ?? []).map((r) => r.i));
      for (const i of want) expect(got.has(i)).toBe(true);
    }
  });

  test("rows without a place are left out", () => {
    expect(splitAreas([{ p: null }], (r) => r.p, 100).size).toBe(0);
  });
});

describe("footprints and floodmap spatial grids", () => {
  test("a ring survives encoding to within half a decimetre, without its closing vertex", () => {
    const [x, y] = footXY(-73.943348, 40.681207);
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

  test("floodmap ring round-trips relative to cell corner", () => {
    const [cx, cy] = floodCellOf(-73.98, 40.72);
    const corner = floodCellCorner(cx, cy);
    const ring: [number, number][] = [
      [-73.98, 40.72],
      [-73.979, 40.72],
      [-73.979, 40.721],
      [-73.98, 40.72],
    ];
    const back = decodeFloodRing(encodeFloodRing(ring, corner), corner);
    expect(back).toHaveLength(4);
    expect(floodCellsIn(-73.98, 40.72, -73.979, 40.721)).toContain(`${cx}_${cy}`);
  });
});

describe("lotsun pure sun math", () => {
  test("computes winter and summer sunlight for a standalone building", () => {
    const lon = -73.9857, lat = 40.7484;
    const [x, y] = footXY(lon, lat);
    const c = footCellOf(x, y);
    const ring: [number, number][] = [
      [x - 10, y - 10],
      [x + 10, y - 10],
      [x + 10, y + 10],
      [x - 10, y + 10],
    ];
    const cell: FootCell = { v: 1, c, b: [["1008350041", 120, 100, [encodeRing(ring, c)]]] };
    expect(lotSunCells(lon, lat).inner).toHaveLength(9);
    expect(lotSunCells(lon, lat).outer).toHaveLength(16);
    const days = { winter: "2026-12-21", summer: "2026-06-21" };
    const sun = lotSunOf([cell], [], { bbl: "1008350041", lon, lat, floors: 4 }, days);
    expect(sun).not.toBeNull();
    expect(sun!.w).toHaveLength(4);
    expect(sun!.s).toHaveLength(4);
    expect(sun!.s[0]!).toBeGreaterThan(sun!.w[0]!);
    expect(briefOf(sun!, days).hours).toHaveLength(4);
  });
});
