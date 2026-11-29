import { describe, expect, test } from "bun:test";
import { polarityOf, dirWeight } from "../src/standouts/relevance";
import { pctOf, robustZ, scanLevel, type MeasureIn, type Place } from "../src/standouts/scan";

// A seeded generator, so the null run is the same every time.
const rng = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const pois = (r: () => number, lambda: number) => { let k = 0, p = Math.exp(-lambda), s = p; const u = r(); while (u > s && k < 1000) { k++; p *= lambda / k; s += p; } return k; };

const places: Place[] = Array.from({ length: 120 }, (_, i) => ({ id: `P${i}`, borough: i < 60 ? "Brooklyn" : "Queens", homes: 2000 + (i % 7) * 500 }));
const measure = (m: string, rate: (p: Place) => number, seed: number, polarity: MeasureIn["polarity"] = "worse"): MeasureIn => {
  const r = rng(seed);
  const year = () => new Map(places.map((p) => [p.id, pois(r, (rate(p) * p.homes) / 1000)]));
  return { m, dataset: m.split(".")[0]!, label: m, polarity, relevance: 1, year: 2025, cur: year(), prev: year() };
};

describe("standouts", () => {
  test("pure noise yields nothing", () => {
    const ms = Array.from({ length: 30 }, (_, k) => measure(`d${k}`, () => 10, 100 + k));
    const out = scanLevel(places, ms, 500);
    expect([...out.values()].flat().length).toBe(0);
  });
  test("a planted place on one measure is found, in its borough, ranked first", () => {
    const ms = [measure("bugs", (p) => (p.id === "P7" ? 60 : 10), 7), ...Array.from({ length: 20 }, (_, k) => measure(`d${k}`, () => 10, 200 + k))];
    const out = scanLevel(places, ms, 500);
    const s = out.get("P7")?.[0];
    expect(s?.m).toBe("bugs");
    expect(s?.borough).toBe("Brooklyn");
    expect(s?.rank).toBe(1);
    expect(s?.of).toBe(60);
    expect(s!.ratio).toBeGreaterThan(3);
    expect(s!.q).toBeLessThan(0.01);
    expect([...out.keys()]).toEqual(["P7"]);
  });
  test("a one-year spike does not pass", () => {
    const m = measure("sweep", (p) => (p.id === "P3" ? 80 : 10), 3);
    m.prev = new Map([...m.prev!].map(([id, n]) => [id, id === "P3" ? 20 : n]));
    expect(scanLevel(places, [m], 500).size).toBe(0);
  });
  test("small places and small counts are left out", () => {
    const tiny = places.map((p) => (p.id === "P9" ? { ...p, homes: 100 } : p));
    const m = measure("bugs", (p) => (p.id === "P9" ? 500 : 10), 9);
    expect(scanLevel(tiny, [m], 500).get("P9")).toBeUndefined();
    const rare = measure("rare", (p) => (p.id === "P5" ? 2 : 0.1), 5);
    expect(scanLevel(places, [rare], 500).get("P5")).toBeUndefined();
  });
  test("fewer is flagged only where more is better", () => {
    const low = (pol: MeasureIn["polarity"]) => measure("trees", (p) => (p.id === "P11" ? 1 : 30), 11, pol);
    expect(scanLevel(places, [low("better")], 500).get("P11")?.[0]?.dir).toBe(-1);
    expect(scanLevel(places, [low("worse")], 500).get("P11")).toBeUndefined();
  });
  test("one per dataset, strongest first", () => {
    const a = measure("x.a", (p) => (p.id === "P2" ? 50 : 10), 21), b = measure("x.b", (p) => (p.id === "P2" ? 90 : 10), 22);
    const out = scanLevel(places, [a, b], 500).get("P2")!;
    expect(out.length).toBe(1);
    expect(out[0]!.m).toBe("x.b");
  });
  test("one place holding most of the city's count is an artifact, not a standout", () => {
    // The test generator caps a draw at 1,000, so the pileup is kept under it.
    const m = measure("filings", (p) => (p.id === "P4" ? 400 : 1), 4);
    expect(scanLevel(places, [m], 500).get("P4")).toBeUndefined();
  });
  test("robust z and percentiles", () => {
    const z = robustZ(places, new Map(places.map((p) => [p.id, p.homes / 100])));
    expect(Math.abs(z.get("P0")!)).toBeLessThan(3);
    expect(pctOf([1, 2, 3, 4], 4)).toBe(87.5);
  });
  test("polarity from words, and how a direction reads", () => {
    expect(polarityOf("rodents.active-rat-signs", "Rodent inspections: active rat signs")).toBe("worse");
    expect(polarityOf("trees.good", "Street trees: good")).toBe("better");
    expect(polarityOf("citibike", "Citi Bike stations")).toBe("neutral");
    expect(dirWeight("worse", -1)).toBe(0);
    expect(dirWeight("neutral", 1)).toBeLessThan(dirWeight("worse", 1));
  });
});
