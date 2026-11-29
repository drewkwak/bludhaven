import { expect, test } from "bun:test";
import { isResidentialNta } from "../src/lib/rates";

test("homes count, parks, airports, cemeteries and Rikers do not", () => {
  expect(["BK0101", "MN0604", "QN0101", "BX1001", "SI0302"].every(isResidentialNta)).toBe(true);
  expect(["QN0151", "QN8081", "QN8381", "BK1771", "MN6491", "BK5561", "SI9561"].some(isResidentialNta)).toBe(false);
});

test("rankings keep tracts and ZIPs, and drop non-residential neighborhoods", async () => {
  const { rankablePlace } = await import("../src/lib/view");
  expect(rankablePlace("tract", "36081017901")).toBe(true);
  expect(rankablePlace("zip", "11104")).toBe(true);
  expect(rankablePlace("nta", "QN0201")).toBe(true);
  expect(["QN0161", "QN0261", "QN8081", "BK0261"].some((id) => rankablePlace("nta", id))).toBe(false);
});

test("a survey estimate the Census Bureau would call unreliable never ranks", async () => {
  const { reliable } = await import("../src/lib/view");
  expect(reliable(2000, 300)).toBe(true);
  expect(reliable(4984, 4000)).toBe(false);
  expect(reliable(1500, null)).toBe(true);
});

test("a tract ranks only when its neighborhood is residential", async () => {
  const { rankablePlace } = await import("../src/lib/view");
  const ntaOf = (t: string) => ({ "36081038302": "QN8191", "36047030600": "BK1802" })[t];
  expect(rankablePlace("tract", "36081038302", ntaOf)).toBe(false);
  expect(rankablePlace("tract", "36047030600", ntaOf)).toBe(true);
  expect(rankablePlace("tract", "36047030600")).toBe(true);
});

test("a change ranks only when the change itself is reliable, not just its two rents", async () => {
  const { classify, inRank } = await import("../src/lib/view");
  const cube = (value: number[], moe: number[]) => ({
    kind: "slice" as const, basis: "real-all" as const, dollarYear: 2024, nAreas: value.length,
    years: [{ year: 2024, value: Uint16Array.from(value), moe: Uint16Array.from(moe), flags: new Uint8Array(value.length) }],
  });
  // Midtown tract 94: $854 ±66 to $3,316 ±1,620 is "+288%", clear of a ±190-point margin, but no more than a guess.
  // Williamsburg tract 547: $950 ±234 to $3,175 ±555 is +234% ±63, a change worth ranking.
  const f = classify("change", [], ["94", "547"], cube([3316, 3175], [1620, 555]), cube([854, 950], [66, 234]));
  expect(f.areas.map((a) => a.clear)).toEqual([true, true]);
  expect(f.areas.map(inRank)).toEqual([false, true]);
  // The amount lens ranks rents, not changes: the same tract may rank there.
  expect(inRank(classify("amount", [], ["94"], cube([3316], [1620]), cube([854], [66])).areas[0]!)).toBe(true);
});
