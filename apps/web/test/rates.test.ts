import { describe, expect, test } from "bun:test";
import type { AcsSet } from "@bludhaven/schema";
import { perFor, ratesPer, setApart, weighedDown } from "../src/lib/rates";

const acs = {
  fields: ["population", "housing_units"], tract: { a: [2000, 50, 800, 20], b: [100, 10, 40, 5], c: [10000, 90, 4000, 40] }, nta: {}, zip: {},
} as unknown as AcsSet;

describe("rates", () => {
  test("per 1,000, small places left out", () => {
    const r = ratesPer(acs, "tract", "residents", [{ id: "a", v: 40 }, { id: "b", v: 30 }, { id: "c", v: 100 }]);
    expect(r).toMatchObject([{ id: "a", v: 20, n: 40, den: 2000 }, { id: "c", v: 10, n: 100, den: 10000 }]);
    expect(ratesPer(acs, "tract", "homes", [{ id: "a", v: 8 }])[0]!.v).toBe(10);
    expect(perFor("housing")).toBe("homes");
    expect(perFor("311")).toBe("residents");
  });
  test("a business district (2+ jobs a resident) has no per-resident rate or rank (ADR 0032)", async () => {
    const { isBusy, jobsPerResident, perThousand } = await import("../src/lib/per");
    const busy = { ...acs, jobs: { source: "t", year: 2022, tract: { a: 30000, c: 3000 }, nta: {}, zip: {}, city: { nyc: 1 } } } as unknown as AcsSet;
    expect(jobsPerResident(busy, "tract", "a")).toBe(15);
    expect(isBusy(busy, "tract", "c")).toBe(false);
    expect(ratesPer(busy, "tract", "residents", [{ id: "a", v: 40 }, { id: "c", v: 100 }]).map((r) => r.id)).toEqual(["c"]);
    expect(ratesPer(busy, "tract", "homes", [{ id: "a", v: 8 }])).toHaveLength(1);
    expect(perThousand(busy, "tract", "a", 40, null, "residents")).toBeNull();
    // Without jobs in the set, nothing changes.
    expect(isBusy(acs, "tract", "a")).toBe(false);
  });
});

// QA-82: "illegal parking hotspots" led with Gowanus tract 63, 1,904 residents and 5,521 requests
// (2,900 per 1,000), over Long Island City tract 7.01, 3,692 residents and 8,627 requests.
test("a small place's burst ranks below a full-size place's larger count", async () => {
  const { shrunkRates } = await import("../src/lib/per");
  const typical = Array.from({ length: 9 }, () => ({ n: 175, den: 3700 }));
  const [gowanus, lic] = shrunkRates([{ n: 5521, den: 1904 }, { n: 8627, den: 3692 }, ...typical]);
  expect(lic!).toBeGreaterThan(gowanus!);
  // Places all at one rate keep it.
  const flat = shrunkRates([{ n: 50, den: 1000 }, { n: 50, den: 1000 }, { n: 50, den: 1000 }]);
  expect(flat[0]).toBeCloseTo(50);
});

describe("setApart", () => {
  const row = (id: string, v: number, n: number) => ({ id, v, n });
  test("a rate more than five times the next is set apart", () => {
    const { kept, apart } = setApart([row("b", 40, 900), row("pile", 26748, 127544), row("c", 30, 500), row("d", 20, 400)]);
    expect(apart.map((x) => x.id)).toEqual(["pile"]);
    expect(kept.map((x) => x.id)).toEqual(["b", "c", "d"]);
  });
  test("a close leader, or a small count, stays ranked", () => {
    expect(setApart([row("a", 90, 900), row("b", 40, 900), row("c", 30, 900)]).apart).toEqual([]);
    expect(setApart([row("a", 900, 40), row("b", 40, 900), row("c", 30, 900)]).apart).toEqual([]);
  });
});

test("a smaller place ranked below one with a lower rate is named, so the order doesn't read as wrong", () => {
  const rows = [{ id: "a", v: 48 }, { id: "b", v: 62 }, { id: "c", v: 40 }, { id: "d", v: 45 }];
  expect([...weighedDown(rows)]).toEqual(["b", "d"]);
  expect(weighedDown([{ id: "a", v: 3 }, { id: "b", v: 2 }]).size).toBe(0);
});
