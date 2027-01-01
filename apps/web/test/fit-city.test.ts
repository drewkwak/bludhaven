import { describe, expect, test } from "bun:test";
import { SHORES, fitCity, type Box, type Point, type Scene } from "../src/features/guide/fitCity";
import { offsetOf } from "../src/features/poster/geometry";

const shore = SHORES.map(([lon, lat]) => offsetOf(lon, lat, [-73.94, 40.7], 10.2));
const scene = (w: number, h: number): Scene => ({ w, h, d: 1400, ox: 0.5, oy: 0.55, tilt: 56, spin: -24 });
const ZOOM = { most: 1.1, least: 0.36 };
/** The readout at the top left and the key at the bottom left, as the home page lays them. */
const covers = (h: number, read: number): Box[] => [
  { left: 32, top: 20, right: 648, bottom: 20 + read },
  { left: 32, top: h - 74, right: 600, bottom: h - 28 },
];

describe("the city fits its stage", () => {
  test("on a tablet, where the panels run the width of the stage", () => {
    const over = [
      { left: 32, top: 20, right: 464, bottom: 183 },
      { left: 32, top: 572, right: 464, bottom: 634 },
    ];
    expect(fitCity(scene(520, 662), shore, over, ZOOM)?.zoom).toBeGreaterThan(ZOOM.least);
  });

  test("at laptop and desktop sizes, clear of the readout and the key", () => {
    const sizes: [number, number, number][] = [
      [776, 614, 150],
      [936, 794, 150],
      [2056, 1194, 228],
    ];
    for (const [w, h, read] of sizes)
      expect(fitCity(scene(w, h), shore, covers(h, read), ZOOM)?.zoom).toBeGreaterThan(0.4);
  });

  test("bigger where there is more room, never past the most", () => {
    const small = fitCity(scene(776, 614), shore, covers(614, 150), ZOOM);
    const big = fitCity(scene(2056, 1194), shore, covers(1194, 228), ZOOM);
    expect(big?.zoom).toBeGreaterThan(small?.zoom ?? 9);
    expect(big?.zoom).toBeLessThanOrEqual(ZOOM.most);
  });

  test("smaller when something tall stands at the top of the city", () => {
    const flat = fitCity(scene(936, 794), shore, covers(794, 130), ZOOM);
    const tower = shore.map(([x, y]): Point => [x, y, 170]);
    const tall = fitCity(scene(936, 794), [...shore, ...tower], covers(794, 130), ZOOM);
    expect(tall?.zoom).toBeLessThan(flat?.zoom ?? 0);
    expect(tall?.zoom).toBeGreaterThan(0.4);
  });

  test("nothing when no size clears what covers the stage", () => {
    expect(fitCity(scene(776, 614), shore, [{ left: 0, top: 0, right: 776, bottom: 600 }], ZOOM)).toBeUndefined();
  });
});
