import { expect, test } from "bun:test";
import { percentRanks, relatePairs, rhoOf } from "../src/lib/relate";
import { relateRentQuery } from "../src/lib/askLocal";

test("evictions against rent: a relate of the named count with rent", () => {
  const q = relateRentQuery("Do evictions track rent increases?");
  expect(q?.op).toBe("relate");
  expect(q?.measures.map((m) => ("dataset" in m ? m.dataset : ""))).toEqual(["evictions", "rent"]);
  expect(relateRentQuery("rent in Astoria")).toBeUndefined();
  expect(relateRentQuery("do evictions track anything")).toBeUndefined();
});

test("pairs keep residential neighborhoods with enough homes, per 1,000 homes", () => {
  const counts = new Map([
    ["BK0101", 50],
    ["BK0102", 5],
    ["QN8381", 90],
    ["MN0101", 30],
  ]);
  const homes = new Map([
    ["BK0101", 10000],
    ["BK0102", 300],
    ["QN8381", 2000],
    ["MN0101", 6000],
  ]);
  const rent = new Map([
    ["BK0101", 40],
    ["BK0102", 10],
    ["QN8381", 5],
    ["MN0101", Number.NaN],
  ]);
  expect(relatePairs(counts, homes, rent)).toEqual([{ id: "BK0101", a: 5, b: 40 }]);
});

test("ranks and the correlation behave", () => {
  expect(percentRanks([3, 1, 2])).toEqual([1, 0, 0.5]);
  const pairs = Array.from({ length: 10 }, (_, i) => ({ id: String(i), a: i, b: i * 2 }));
  expect(rhoOf(pairs)).toBeCloseTo(1);
});
