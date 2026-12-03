import { describe, expect, test } from "bun:test";
import { areaKey, areasNear, splitAreas } from "../src/areas";

const metres = ([x1, y1]: readonly [number, number], [x2, y2]: readonly [number, number]) =>
  Math.hypot((x2 - x1) * 111_320 * Math.cos((40.7 * Math.PI) / 180), (y2 - y1) * 111_320);

describe("area files", () => {
  test("a point's own cell is among the cells near it", () => {
    expect(areasNear(-73.9857, 40.7484, 500)).toContain(areaKey(-73.9857, 40.7484));
  });

  test("the file of an address's cell holds every row within reach of it", () => {
    // A pseudo-random scatter over the city.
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
