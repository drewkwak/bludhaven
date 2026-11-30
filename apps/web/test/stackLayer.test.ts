import { describe, expect, test } from "bun:test";
import type { Places } from "../src/lib/data";
import type { MeasureSeries } from "../src/lib/measures";
import { STACK_COLORS, stackLayer, topThird } from "../src/features/place/stackLayer";

const series = (rates: (number | null)[]): MeasureSeries =>
  ({ from: 2022, to: 2024, tracts: rates.map((rate, i) => ({ id: `t${i}`, rate })) }) as unknown as MeasureSeries;
const places = {
  tract: Object.fromEntries(
    Array.from({ length: 6 }, (_, i) => [`t${i}`, [`Tract ${i}`, "X", "Brooklyn", -73.9 + i / 100, 40.7]]),
  ),
} as unknown as Places;

describe("stackLayer", () => {
  test("first colors, second dots, third outlines", () => {
    const st = stackLayer(
      [series([1, 2, 3, 4, 5, 6]), series([6, 0, null, 1, 1, 1]), series([1, 9, 8, 2, 3, 4])],
      places,
    );
    expect(Object.keys(st.fill!.colors)).toHaveLength(6);
    expect(st.dots!.color).toBe(STACK_COLORS[1]);
    expect(st.dots!.points.map((p) => p[3])).toEqual(["t0", "t1", "t3", "t4", "t5"]);
    expect(st.outline!.ids).toEqual(["t1", "t2"]);
  });
  test("a missing measure leaves its look off", () => {
    const st = stackLayer([series([1, 2]), undefined, undefined], places);
    expect(st.fill).toBeDefined();
    expect(st.dots).toBeUndefined();
    expect(st.outline).toBeUndefined();
  });
  test("top third keeps ties and skips zeros", () => {
    expect(topThird(series([5, 5, 1, 0, 0, null]))).toEqual(["t0", "t1"]);
    expect(topThird(series([0, 0, null]))).toEqual([]);
  });
});
