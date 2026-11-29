import { expect, test } from "bun:test";
import { encodeRing, footCellOf, type FootCell } from "@bludhaven/schema/footprints";
import { blockers, sunDay, wallCells, withPlanned } from "../src/features/dossier/stage/hologram/sun";
import { buildScene, PLAN_FRAME_M } from "../src/features/dossier/stage/hologram/scene";
import { sunWork } from "../src/features/dossier/stage/hologram/sunwork";

// A three-story building on an open street, and a 17-story building planned 40 m to its south.
const LON = -73.9517,
  LAT = 40.6504;
const M = { x: 84_421, y: 111_035 };
const at = (dx: number, dy: number): [number, number] => {
  const x = (LON + 74.3) * M.x + dx,
    y = (LAT - 40.45) * M.y + dy;
  return [x, y];
};
const box = (dx: number, dy: number, w: number, d: number) => [
  at(dx, dy),
  at(dx + w, dy),
  at(dx + w, dy + d),
  at(dx, dy + d),
];
const [x0, y0] = at(-6, -8);
const c = footCellOf(x0, y0);
const cells: FootCell[] = [{ v: 1, c, b: [["3051050014", 110, 0, [encodeRing(box(-6, -8, 12, 16), c)]]] }];
const lotRing = box(-15, -75, 30, 30);
const pc = footCellOf(lotRing[0]![0], lotRing[0]![1]);
const planned = [{ heightM: 54.6, stories: 17, cell: pc, rings: [encodeRing(lotRing, pc)] }];
const lot = { bbl: "3051050014", lon: LON, lat: LAT, floors: 3, open: [] };

test("a planned building becomes a box at its permitted height, and the camera frames it", () => {
  const plain = buildScene(cells, lot)!;
  const s = buildScene(cells, { ...lot, planned })!;
  expect(s.plans).toHaveLength(1);
  expect(s.plans![0]!.z1).toBeCloseTo(54.6, 5);
  expect(s.plans![0]!.d).toBeLessThan(PLAN_FRAME_M);
  expect(s.frameTop).toBeCloseTo(54.6, 5);
  expect(s.view).toBeGreaterThan(plain.view);
  // The street as it stands is the same with or without plans.
  expect(s.prisms).toHaveLength(plain.prisms.length);
});

test("with the planned building standing, the south wall loses winter sun and never gains any", () => {
  const s = buildScene(cells, { ...lot, planned })!;
  const B = blockers(s.prisms);
  const walls = wallCells(s, B);
  const d = sunDay("2026-12-21", LAT, LON, walls, s.floors, B);
  const w = withPlanned(d, walls, s.floors, blockers(s.plans!));
  const sum = (rows: readonly Uint8Array[]) => rows.reduce((a, r) => a + r.reduce((x, v) => x + v, 0), 0);
  expect(sum(w.lit)).toBeLessThan(sum(d.lit));
  w.lit.forEach((row, i) => row.forEach((v, k) => v && expect(d.lit[i]![k]).toBe(1)));
  // June's high sun clears it.
  const j = sunDay("2026-06-21", LAT, LON, walls, s.floors, B);
  expect(sum(withPlanned(j, walls, s.floors, blockers(s.plans!)).floors)).toBe(sum(j.floors));
});

test("the sun work reports kept sun only with plans on, and marks lost cells in the layer", () => {
  const s = buildScene(cells, { ...lot, planned })!;
  const work = sunWork(s, cells, { lat: LAT, lon: LON });
  work.more([]);
  const off = work.day("2026-12-21")!;
  expect(off.kept).toBeNull();
  expect(work.layer(12 * 60)!.plans).toBeNull();
  const on = work.day("2026-12-21", true)!;
  expect(on.kept).toHaveLength(on.floors.length);
  const lost = on.floors.some((f, i) => f.some((v, k) => v && !on.kept![i]![k]));
  expect(lost).toBe(true);
  const layers = on.minutes.map((m) => work.layer(m)!);
  expect(layers.some((l) => l.lit.includes(2))).toBe(true);
  expect(layers[0]!.plans).toHaveLength(1);
});
