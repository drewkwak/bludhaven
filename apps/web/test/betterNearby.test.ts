import { describe, expect, test } from "bun:test";
import { betterNearby, cellsAround, metres, nearbyCell, type NearbyRow } from "../src/features/dossier/betterNearby";

const AT: [number, number] = [-73.9776, 40.7316];
// A row about `m` metres north of AT.
const row = (bbl: string, m: number, homes: number, hpd: number, c = 0, rats = 0, rs = 0): NearbyRow => [
  bbl,
  `${bbl} EXAMPLE STREET`,
  AT[0],
  AT[1] + m / 110_540,
  homes,
  rs,
  hpd,
  c,
  rats,
  1950,
];
const here = { bbl: "1000000001", at: AT, homes: 100, hpd: 60, openC: 2, rats: 0, stabilized: true };

describe("better nearby", () => {
  test("three or more clearly better, similar buildings within the walk, nearest first", () => {
    const r = betterNearby(here, [
      row("1", 300, 90, 5, 0, 0, 80),
      row("2", 100, 120, 10),
      row("3", 500, 60, 2, 0, 0, 50),
      row("4", 200, 80, 1),
    ]);
    expect(r.here).toBe(60);
    expect(r.list.map((b) => b.bbl)).toEqual(["1", "3", "2", "4"]);
    expect(r.list[0]!.stabilized).toBe(true);
    expect(r.list[0]!.walkMin).toBe(5);
  });
  test("too far, too different in size, open hazards, rats, or not half as many: left out", () => {
    const r = betterNearby(here, [
      row("far", 900, 100, 1),
      row("tiny", 50, 8, 0),
      row("haz", 50, 100, 1, 1),
      row("rat", 50, 100, 1, 0, 2),
      row("close", 50, 100, 35),
    ]);
    expect(r.list).toEqual([]);
  });
  test("a building with a fine record gets no list", () => {
    expect(
      betterNearby({ ...here, hpd: 5, openC: 0 }, [row("1", 100, 100, 0), row("2", 100, 100, 0), row("3", 100, 100, 0)])
        .list,
    ).toEqual([]);
  });
  test("fewer than three better ones: nothing shown", () => {
    expect(betterNearby(here, [row("1", 100, 100, 0), row("2", 100, 100, 0)]).list).toEqual([]);
  });
  test("cells: the nine around a point include its own, and the walk never leaves them", () => {
    const own = nearbyCell(AT[0], AT[1]);
    expect(cellsAround(AT[0], AT[1])).toContain(own);
    expect(metres(AT, [AT[0], AT[1] + 0.01])).toBeGreaterThan(1000);
  });
});
