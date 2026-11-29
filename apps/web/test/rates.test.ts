import { describe, expect, test } from "bun:test";
import type { AcsSet } from "@bludhaven/schema";
import { perFor, ratesPer } from "../src/lib/rates";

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
