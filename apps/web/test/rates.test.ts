import { describe, expect, test } from "bun:test";
import type { AcsSet } from "@bludhaven/schema";
import { perFor, ratesPer } from "../src/lib/rates";

const acs = {
  fields: ["population", "housing_units"],
  tract: {
    a: [2000, 50, 800, 20],
    b: [100, 10, 40, 5],
    c: [10000, 90, 4000, 40],
  },
  nta: {},
  zip: {},
} as unknown as AcsSet;

describe("rates", () => {
  test("per 1,000, small places left out", () => {
    const r = ratesPer(acs, "tract", "residents", [
      { id: "a", v: 40 },
      { id: "b", v: 30 },
      { id: "c", v: 100 },
    ]);
    expect(r).toEqual([
      { id: "a", v: 20, n: 40, den: 2000 },
      { id: "c", v: 10, n: 100, den: 10000 },
    ]);
    expect(ratesPer(acs, "tract", "homes", [{ id: "a", v: 8 }])[0]!.v).toBe(10);
    expect(perFor("housing")).toBe("homes");
    expect(perFor("311")).toBe("residents");
  });
});
