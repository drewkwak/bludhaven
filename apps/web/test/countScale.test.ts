import { describe, expect, test } from "bun:test";
import { anyShare, countBreaks, fitCounts, RAMP, ZERO } from "../src/lib/countScale";
import type { EventFrame } from "../src/lib/eventFrame";

const frameOf = (values: (number | null)[]): EventFrame =>
  ({
    dataset: "x",
    level: "tract",
    year: 2025,
    period: "2025",
    unit: "count",
    categories: [],
    years: [2025],
    fullYears: [2025],
    rankable: true,
    caveats: [],
    src: { ids: "", series: "", scale: 1 },
    frame: {
      ids: values.map((_, i) => `t${i}`),
      breaks: [4, 8, 15, 30, 45, 200],
      areas: values.map((value) => ({
        value,
        moe: null,
        top: false,
        xw: false,
        change: null,
        changeMoe: null,
        clear: false,
        k: 0,
        rank: true,
      })),
    },
  }) as unknown as EventFrame;

describe("the count scale fits what is on screen", () => {
  test("poll sites: 0 and 1 are far apart, and 1 is never the darkest blue", () => {
    const f = fitCounts(frameOf([0, 0, 0, 1, 1, 2, 3, 0]));
    const k = f.frame.areas.map((a) => a.k);
    expect(k[0]).toBe(ZERO);
    expect(k[3]).toBe(RAMP - 3);
    expect(k[6]).toBe(RAMP - 1);
    expect(f.frame.breaks).toEqual([2, 3]);
    expect(f.shift).toBe(4);
  });
  test("rats in Bushwick: tracts with hundreds are told apart inside the place", () => {
    const vals = [878, 900, 950, 1000, 1050, 1100, 1195, 5, 2];
    const within = new Set(["t0", "t1", "t2", "t3", "t4", "t5", "t6"]);
    const f = fitCounts(frameOf(vals), within);
    const inside = f.frame.areas.slice(0, 7).map((a) => a.k);
    expect(new Set(inside).size).toBeGreaterThanOrEqual(4);
    expect(inside[0]).toBeLessThan(inside[6]!);
  });
  test("many distinct counts: quantile classes, never the darkest color", () => {
    const vals = Array.from({ length: 500 }, (_, i) => i);
    const f = fitCounts(frameOf(vals));
    expect(Math.min(...f.frame.areas.filter((a) => a.k >= 0).map((a) => a.k))).toBeGreaterThanOrEqual(1);
    expect(f.frame.breaks.length).toBeLessThanOrEqual(RAMP - 2);
    expect([...f.frame.breaks].sort((a, b) => a - b)).toEqual([...f.frame.breaks]);
  });
  test("no value stays hatched; a zero is plain", () => {
    const f = fitCounts(frameOf([null, 0, 5]));
    expect(f.frame.areas.map((a) => a.k)[0]).toBe(-1);
    expect(f.frame.areas.map((a) => a.k)[1]).toBe(ZERO);
  });
  test("all zeros: no breaks, nothing colored", () => {
    expect(countBreaks([0, 0, 0])).toEqual([]);
    expect(anyShare(frameOf([0, 0, 1, null]))).toEqual({ any: 1, of: 3 });
  });
});
