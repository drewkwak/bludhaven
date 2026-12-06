// ADR 0020: lots against buildings like them.
import { describe, expect, test } from "bun:test";
import { bandOf, eraOf, groupOf, measureOf, slug, widenGroups, type LotData, type LotRow } from "../src/lots/peers";
import { scanLots } from "../src/standouts/lots";

/** A peer group of `n` lots with 20 homes built in 1930 in Brooklyn, and counts from `f`. */
function data(n: number, f: (i: number, year: number) => number): LotData {
  const lots: LotRow[] = Array.from({ length: n }, (_, i) => ({ bbl: `3${String(1000 + Math.floor(i / 20)).padStart(5, "0")}${String(1 + (i % 20)).padStart(4, "0")}`, boro: "3", homes: 20, built: 1930, group: groupOf("3", 20, 1930)! }));
  const counts = new Map([["hpdviol", new Map([2024, 2025].map((y) => [y, new Map(lots.map((l, i) => [l.bbl, f(i, y)]))] as const))]]);
  return { lots, counts, latest: new Map([["hpdviol", 2025]]), lastMonth: 311, measures: new Map([["hpdviol", measureOf("hpdviol")]]) };
}

describe("peers", () => {
  test("bands, eras and groups", () => {
    expect(bandOf(2)).toBeNull();
    expect(bandOf(6)).toEqual([6, 19]);
    expect(bandOf(150)).toEqual([100, null]);
    expect(eraOf(1925)).toEqual([null, 1939]);
    expect(eraOf(1965)).toEqual([1940, 1979]);
    expect(eraOf(null)).toEqual([null, null]);
    expect(groupOf("3", 25, 1925)).toBe("3|20|-");
    expect(groupOf("3", 25, 1990)).toBe("3|20|1980");
    expect(groupOf("3", 25, 0)).toBe("3|20|u");
    expect(groupOf("1", 2, 1925)).toBeNull();
  });
  test("a small peer group drops its era, and one still too small is not compared", () => {
    const mk = (n: number, boro: string, built: number) => Array.from({ length: n }, (_, i) => ({ bbl: `${boro}0000${String(i).padStart(5, "0")}`, boro, homes: 120, built, group: groupOf(boro, 120, built)! }));
    const w = widenGroups([...mk(28, "5", 1990), ...mk(40, "5", 1930), ...mk(60, "1", 1930), ...mk(10, "2", 1930)]);
    expect(new Set(w.filter((l) => l.boro === "5").map((l) => l.group))).toEqual(new Set(["5|100|*"]));
    expect(w.filter((l) => l.boro === "1").every((l) => l.era && l.group === "1|100|-")).toBe(true);
    expect(w.some((l) => l.boro === "2")).toBe(false);
  });
  test("measure keys stay URL-safe and keep their words", () => {
    expect(measureOf("hpdcomp.HEAT/HOT WATER")).toMatchObject({ key: "hpdcomp.heat-hot-water", lane: "hpdcomp", label: "Problems reported to HPD: heat/hot water" });
    expect(measureOf("hpdviol.c").lane).toBe("hpdviol");
    expect(slug("UNSANITARY CONDITION")).toBe("unsanitary-condition");
  });
});

describe("lot standouts", () => {
  test("a building far above buildings like it, two years running, stands out; its peers do not", () => {
    const d = data(300, (i, y) => (i === 7 ? (y === 2025 ? 90 : 60) : 6 + (i * 7) % 9));
    const blocks = scanLots(d, 2026);
    const all = blocks.flatMap((b) => Object.entries(b.lots));
    expect(all.map(([bbl]) => bbl)).toEqual([d.lots[7]!.bbl]);
    const s = all[0]![1][0]!;
    expect(s).toMatchObject({ m: "hpdviol", borough: "Brooklyn", rank: 1, of: 300, peer: { homes: [20, 49], built: [null, 1939] } });
    expect(s.ratio).toBeGreaterThan(8);
  });
  test("a one-year spike does not stand out", () => {
    const d = data(300, (i, y) => (i === 7 && y === 2025 ? 90 : 6 + (i * 7) % 9));
    expect(scanLots(d, 2026)).toEqual([]);
  });
  test("small homes are never compared", () => {
    const d = data(300, (i, y) => (i === 7 ? (y === 2025 ? 90 : 60) : 6 + (i * 7) % 9));
    d.lots = d.lots.map((l) => ({ ...l, homes: 4, group: groupOf("3", 4, 1930)! }));
    expect(scanLots(d, 2026)).toEqual([]);
  });
});
