import { describe, expect, mock, test } from "bun:test";

import {
  FOOT_CELL_M,
  FOOT_LAT0,
  FOOT_LON0,
  FOOT_M_PER_DEG,
  footCellKey,
  footCellOf,
  type FootCell,
} from "@bludhaven/schema/footprints";

// The tile reader takes its bucket from cloudflare:workers; these tests never reach it. Imported after
// the mock: a static import is linked before mock.module runs, so on its own (or first in a run, as on
// CI) the file failed to load with "Cannot find package 'cloudflare:workers'".
void mock.module("cloudflare:workers", () => ({ env: {} }));
const { ownRings } = await import("../src/features/dossier/stage/streetmap.server");

const BBL = "1009720001";
const lonOf = (x: number) => x / FOOT_M_PER_DEG.x + FOOT_LON0;
const latOf = (y: number) => y / FOOT_M_PER_DEG.y + FOOT_LAT0;
/** A 20 m square building of `bbl` with its first corner at (x, y) metres in the frame. */
function building(cells: Map<string, FootCell>, x: number, y: number, bbl = BBL) {
  const c = footCellOf(x, y);
  const k = footCellKey(...c);
  const cell = cells.get(k) ?? { v: 1, c, b: [] };
  const dx = Math.round((x - c[0] * FOOT_CELL_M) * 10),
    dy = Math.round((y - c[1] * FOOT_CELL_M) * 10);
  cell.b.push([bbl, 300, 0, [[dx, dy, 200, 0, 0, 200, -200, 0]]]);
  cells.set(k, cell as FootCell);
}
function reader(cells: Map<string, FootCell>) {
  const asked: string[] = [];
  const read = async (k: [number, number]) => (asked.push(footCellKey(...k)), cells.get(footCellKey(...k)));
  return { read, asked };
}
// A point in the middle of a cell.
const X = 40 * FOOT_CELL_M + 125,
  Y = 40 * FOOT_CELL_M + 125;

describe("a lot's own buildings for its street map", () => {
  test("a lot of one building reads the 3 × 3 cells around it", async () => {
    const cells = new Map<string, FootCell>();
    building(cells, X - 10, Y - 10);
    building(cells, X + 500, Y, "1009720002");
    const { read, asked } = reader(cells);
    const own = await ownRings(lonOf(X), latOf(Y), BBL, read);
    expect(own.length).toBe(1);
    expect(asked.length).toBe(9);
  });

  test("a campus reaching toward the edge reads the 5 × 5 and finds its far buildings", async () => {
    const cells = new Map<string, FootCell>();
    for (let i = 0; i < 6; i++) building(cells, X + i * 90, Y);
    const { read, asked } = reader(cells);
    const own = await ownRings(lonOf(X), latOf(Y), BBL, read);
    expect(asked.length).toBe(25);
    expect(own.length).toBe(6);
  });

  test("a lot with nothing near its point looks wider", async () => {
    const cells = new Map<string, FootCell>();
    building(cells, X + 520, Y + 10);
    const { read, asked } = reader(cells);
    expect((await ownRings(lonOf(X), latOf(Y), BBL, read)).length).toBe(1);
    expect(asked.length).toBe(25);
  });
});
