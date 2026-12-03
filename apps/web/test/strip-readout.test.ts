import { describe, expect, test } from "bun:test";
import { busiestPeriods, readoutItems } from "../src/features/dossier/stripReadout";
import type { StripLane } from "../src/features/dossier/EventStrip";

const lane = (key: string, label: string, cells: [number, number][], strong?: [number, number][]): StripLane => ({
  key,
  label,
  cells: new Map(cells),
  ...(strong ? { strong: new Map(strong) } : {}),
  from: 0,
  recent: null,
  total: null,
});

const lanes = [
  lane(
    "a",
    "Housing code violations",
    [
      [1, 2],
      [3, 1],
    ],
    [[1, 1]],
  ),
  lane("b", "Evictions", [
    [1, 1],
    [2, 4],
  ]),
  lane("c", "Permits issued", [[3, 6]]),
];
const fmt = (p: number) => `P${p}`;

describe("strip readout", () => {
  test("lists only lanes with a record in the period", () => {
    expect(readoutItems(lanes, 2).map((x) => x.label)).toEqual(["Evictions"]);
    expect(readoutItems(lanes, 0)).toEqual([]);
  });

  test("ranks periods by readout length, busiest first", () => {
    expect(busiestPeriods(lanes, 0, 3, fmt)).toEqual([1, 3, 2]);
  });

  test("returns every period when there are fewer than k, ties in order", () => {
    expect(busiestPeriods([], 5, 6, fmt)).toEqual([5, 6]);
  });
});
