import { describe, expect, test } from "bun:test";
import { monthIndex, type Lot } from "@bludhaven/schema/building";
import { laneAsked, laneOf, laneYears, worstLots } from "../src/lib/lotLane";

describe("laneOf", () => {
  test("names the lane from its label", () => {
    expect(laneOf("How many evictions has this building had?")).toBe("evict");
    expect(laneOf("how many HPD violations does this building have")).toBe("hpdviol");
    expect(laneOf("any housing court cases at this building")).toBe("litig");
    expect(laneOf("has this building had bedbugs")).toBe("bedbug");
    expect(laneOf("is this a good building to rent in")).toBeUndefined();
  });
  test("laneAsked", () => {
    expect(laneAsked("How many evictions has this building had?")).toBe(true);
    expect(laneAsked("evictions near Astoria")).toBe(false);
  });
});

test("laneYears: by year at the building and summed for the block's homes", () => {
  const m = (y: number, mo: number) => monthIndex(y, mo);
  const lots: Record<string, Lot> = {
    me: { a: "1 A ST", u: 10, e: { evict: [m(2019, 3), 1, m(2019, 9), 2, m(2024, 1), 1] } } as unknown as Lot,
    b: { a: "3 A ST", u: 20, e: { evict: [m(2019, 1), 1] } } as unknown as Lot,
    store: { a: "5 A ST", u: 0, e: { evict: [m(2019, 1), 5] } } as unknown as Lot,
  };
  const r = laneYears(lots, "me", "evict", 2017, 2024)!;
  expect(r.years[0]).toBe(2017);
  expect(r.here).toEqual([0, 0, 3, 0, 0, 0, 0, 1]);
  expect(r.block).toEqual([0, 0, 1, 0, 0, 0, 0, 0]);
  expect(r).toMatchObject({ total: 4, units: 10, blockUnits: 20, blockLots: 1, last: m(2024, 1) });
});

test("a landlord's worst buildings: records in the window per 100 homes, small lots left out", () => {
  const lot = (u: number, e: number[]) => ({ a: `${u} MAIN STREET`, z: null, t: null, u, ut: u, y: null, f: null, c: null, e: { hpdviol: e } }) as unknown as Lot;
  const rows = worstLots({ a: lot(10, [100, 5, 200, 50]), b: lot(4, [150, 4]), c: lot(2, [150, 9]), d: lot(20, [10, 3]) }, "hpdviol", 100, 160);
  expect(rows.map((r) => [r.bbl, r.n, r.per100])).toEqual([["b", 4, 100], ["a", 5, 50]]);
});
