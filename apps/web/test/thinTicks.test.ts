import { describe, expect, test } from "bun:test";
import { thinTicks } from "../src/features/dossier/thinTicks";

const years = (from: number, to: number, step: number): [number, string][] => {
  const out: [number, string][] = [];
  for (let y = from; y <= to; y += step) out.push([y - from, String(y)]);
  return out;
};

describe("thinTicks", () => {
  const ticks = years(2010, 2026, 2); // 9 labels over 17 years
  test("keeps every label when each has room", () => {
    expect(thinTicks(ticks, 17, 800)).toHaveLength(9);
  });
  test("drops labels on a narrow axis so none overlap", () => {
    const kept = thinTicks(ticks, 17, 200);
    const gap = ((kept[1]![0] - kept[0]![0]) / 17) * 200;
    expect(gap).toBeGreaterThanOrEqual(44);
    expect(kept[0]![1]).toBe("2010");
  });
  test("keeps at most five before the width is known", () => {
    expect(thinTicks(ticks, 17, 0).length).toBeLessThanOrEqual(5);
  });
});
