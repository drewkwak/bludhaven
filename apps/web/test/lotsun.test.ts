import { expect, test } from "bun:test";
import { encodeRing, footCellOf, footXY, type FootCell } from "@bludhaven/schema/footprints";
import { briefOf, toLotSun } from "../src/features/dossier/stage/hologram/lotsun";
import { lotSunOf } from "../src/features/dossier/stage/hologram/lotsunOf";
import { buildScene } from "../src/features/dossier/stage/hologram/scene";
import { sunWork } from "../src/features/dossier/stage/hologram/sunwork";

const LON = -73.97,
  LAT = 40.73;
const box = (x: number, y: number, w: number, d: number): [number, number][] => [
  [x, y],
  [x + w, y],
  [x + w, y + d],
  [x, y + d],
];
function cellWith(rows: { bbl: string; h: number; ring: [number, number][] }[]): FootCell {
  const [x, y] = footXY(LON, LAT);
  const c = footCellOf(x, y);
  return {
    v: 1,
    c,
    b: rows.map((r) => [
      r.bbl,
      r.h * 10,
      0,
      [
        encodeRing(
          r.ring.map(([dx, dy]) => [x + dx, y + dy]),
          c,
        ),
      ],
    ]),
  };
}
const DAYS = { winter: "2026-12-21", summer: "2026-06-21" };
const LOT = { bbl: "1009720001", lon: LON, lat: LAT, floors: 6 };

test("the stored sun is the page's own brief, minute for minute", () => {
  // A six-story building with taller ones close on the east, south and west, so the floors differ.
  const cell = cellWith([
    { bbl: "1009720001", h: 18, ring: box(-10, -10, 20, 20) },
    { bbl: "1009720002", h: 22, ring: box(-40, -40, 80, 22) },
    { bbl: "1009720003", h: 22, ring: box(16, -18, 20, 40) },
    { bbl: "1009720004", h: 22, ring: box(-36, -18, 20, 40) },
  ]);
  const stored = lotSunOf([cell], [], LOT, DAYS)!;
  const w = sunWork(buildScene([cell], { ...LOT, open: [] })!, [cell], { lat: LAT, lon: LON });
  w.more([]);
  const live = w.brief(DAYS.winter, DAYS.summer)!;
  const read = briefOf(stored, DAYS);
  expect(read.hours).toEqual(live.hours);
  expect(read.up).toBeCloseTo(live.up, 1);
  expect(read.summer!.hours).toEqual(live.summer!.hours);
  expect(read.buildings).toBe(1);
  expect(stored.w.length).toBe(6);
  // The tall neighbors shade the ground floor more than the top in winter.
  expect(stored.w[0]!).toBeLessThan(stored.w[5]!);
});

test("a lot with no building has no stored sun, and one building's count is left out", () => {
  expect(lotSunOf([cellWith([{ bbl: "1009720002", h: 10, ring: box(400, 400, 5, 5) }])], [], LOT, DAYS)).toBeNull();
  const x = toLotSun({ day: DAYS.winter, hours: [1.5, 2], kept: null, up: 9.25, buildings: 1, summer: null });
  expect(x).toEqual({ w: [90, 120], wu: 555, s: [], su: 0 });
  expect(toLotSun({ day: DAYS.winter, hours: [1], kept: null, up: 9, buildings: 4, summer: null }).n).toBe(4);
  expect(briefOf(x, DAYS).summer).toBeNull();
});
