import { describe, expect, test } from "bun:test";
import { corrWords, joinStats, offPattern, rhoInterval, spearman, toNta, withinAt, type Series } from "../src/lib/join";
import type { Places } from "../src/lib/data";

const ids = Array.from({ length: 10 }, (_, i) => `t${i}`);
const series = (values: (number | null)[], kind: Series["kind"] = "count"): Series => ({ level: "tract", ids, values, kind, label: "x" });

describe("joins by area", () => {
  // Evictions rise with rent change: the top fifth of rent change (t8, t9) has the most evictions.
  const evictions = series([0, 1, 1, 2, 2, 3, 3, 4, 8, 10]);
  const rentChange = series([-5, 0, 2, 4, 6, 8, 10, 12, 30, 40], "rent");

  test("top fifth of the second dataset lights its areas; the primary is compared in and out", () => {
    const j = joinStats(evictions, rentChange, "top")!;
    expect([...j.lit].sort()).toEqual(["t8", "t9"]);
    expect(j.inValue).toBe(9);
    expect(j.outValue).toBe(2);
    expect(j.ratio).toBe(4.5);
    expect(j.rho!).toBeGreaterThan(0.9);
  });
  test("bottom of a count with many zeros is the areas with none", () => {
    const shops = series([0, 0, 0, 0, 0, 1, 2, 0, 3, 0]);
    expect(joinStats(evictions, shops, "bottom")!.lit.size).toBe(7);
    expect(joinStats(evictions, shops, "any")!.lit.size).toBe(3);
    expect(joinStats(evictions, shops, "none")!.lit.size).toBe(7);
    // "top" of a count never lights an area with none, even when the fifth reaches zero.
    expect([...joinStats(evictions, shops, "top")!.lit].sort()).toEqual(["t6", "t8"]);
  });
  test("rent as the primary compares medians, with no ratio", () => {
    const j = joinStats(rentChange, evictions, "top")!;
    expect(j.inValue).toBe(35);
    expect(j.ratio).toBeNull();
  });
  test("missing values and a focus are left out; a missing count is zero", () => {
    const b: Series = { level: "tract", ids: ["t0", "t1"], values: [5, 5], kind: "count", label: "y" };
    const j = joinStats(series([1, 2, null, 4, 5, 6, 7, 8, 9, 10]), b, "any", new Set(["t0", "t1", "t2", "t3"]))!;
    expect(j.inN + j.outN).toBe(3);
    expect(j.inN).toBe(2);
  });
  test("vs lights everything and correlates", () => {
    const j = joinStats(evictions, rentChange, "vs")!;
    expect(j.lit.size).toBe(10);
    expect(j.outValue).toBeNull();
    expect(corrWords(j.rho!)).toMatch(/^very strong positive, 0\.\d\d$/);
    expect(corrWords(-0.35)).toBe("moderate negative, −0.35");
    expect(corrWords(0.05)).toBe("no clear link, 0.05");
  });
  test("levels must meet; tract counts sum into neighborhoods", () => {
    const nta: Series = { level: "nta", ids: ["A"], values: [1], kind: "count", label: "z" };
    expect(joinStats(evictions, nta, "top")).toBeUndefined();
    const places = { tract: Object.fromEntries(ids.map((id, i) => [id, ["", i < 5 ? "A" : "B", "", 0, 0]])), nta: {}, borough: {} } as unknown as Places;
    const s = toNta(evictions, places);
    expect(s.level).toBe("nta");
    expect(Object.fromEntries(s.ids.map((id, i) => [id, s.values[i]]))).toEqual({ A: 6, B: 28 });
  });
  test("a focus maps to NTAs and to the nearest ZIP codes", () => {
    const places = { tract: { a: ["", "N1", "", 0, 0], b: ["", "N2", "", 10, 10] }, nta: {}, borough: {}, zip: { "10001": [0.1, 0], "10002": [9, 9], "10003": [50, 50] } } as unknown as Places;
    const t = new Set(["a", "b"]);
    expect(withinAt("tract", t, places)).toBe(t);
    expect([...withinAt("nta", t, places)!].sort()).toEqual(["N1", "N2"]);
    expect([...withinAt("zip", t, places)!].sort()).toEqual(["10001", "10002"]);
  });
  test("spearman needs enough areas and handles ties", () => {
    expect(spearman([1, 2, 3], [1, 2, 3])).toBeNull();
    expect(spearman([1, 1, 1, 2, 2, 2, 3, 3], [8, 7, 6, 5, 4, 3, 2, 1])!).toBeLessThan(-0.9);
  });
});

describe("rhoInterval and offPattern", () => {
  test("the interval narrows with more areas and holds the estimate", () => {
    const a = rhoInterval(0.4, 50)!, b = rhoInterval(0.4, 2000)!;
    expect(a[0]).toBeLessThan(0.4); expect(a[1]).toBeGreaterThan(0.4);
    expect(b[1] - b[0]).toBeLessThan(a[1] - a[0]);
    expect(rhoInterval(0.4, 8)).toBeUndefined();
  });
  test("off the pattern: high y low x, and low y high x, furthest first", () => {
    const pts = [{ id: "a", x: 0.1, y: 0.9 }, { id: "b", x: 0.2, y: 0.95 }, { id: "c", x: 0.5, y: 0.5 }, { id: "d", x: 0.9, y: 0.1 }];
    const o = offPattern(pts, 2);
    expect(o.upLeft.map((p) => p.id)).toEqual(["a", "b"]);
    expect(o.downRight.map((p) => p.id)).toEqual(["d"]);
  });
});
