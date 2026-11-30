import { expect, test } from "bun:test";
import { CubeFlag, NO_VALUE } from "@bludhaven/schema";
import { cellUnder, scaleFor } from "../src/cubes/cell";

test("one implausible place no longer sets a scale that rounds every ordinary place away", () => {
  // 2,000 tracts with a handful of units with bedbugs each, and one building filing 800,000.
  const values = [...Array.from({ length: 2000 }, (_, i) => (i % 9) + 1), 800_000];
  const s = scaleFor(values);
  expect(s.scale).toBe(1);
  expect(cellUnder(4, s)).toEqual({ value: 4, flags: 0 });
  expect(cellUnder(800_000, s)).toEqual({ value: NO_VALUE - 1, flags: CubeFlag.topCoded | CubeFlag.held });
  // Summed, the ordinary tracts come back exactly.
  const kept = values.map((v) => cellUnder(v, s)).filter((c) => !(c.flags & CubeFlag.held));
  expect(kept.reduce((n, c) => n + c.value * s.scale, 0)).toBe(values.slice(0, -1).reduce((a, b) => a + b, 0));
});

test("a dataset that is big everywhere keeps its plain scale and holds nothing", () => {
  const values = [...Array.from({ length: 2000 }, (_, i) => 2000 + i * 30), 124_000];
  const s = scaleFor(values);
  expect(s).toEqual({ scale: 2 });
  expect(cellUnder(124_000, s).flags).toBe(0);
});

test("small values need no scale", () => {
  expect(scaleFor([0, 3, 40_000])).toEqual({ scale: 1 });
  expect(scaleFor([])).toEqual({ scale: 1 });
});
