import { describe, expect, test } from "bun:test";
import type { AcsSet } from "@bludhaven/schema";
import { perFor, perThousand, rateText } from "../src/lib/per";

const acs = {
  fields: ["population", "housing_units"],
  tract: { big: [4000, 300, 1600, 90], park: [12, 9, 3, 2] },
  nta: {},
  zip: {},
  borough: {},
  city: { nyc: [8_000_000, 0, 3_500_000, 0] },
} as unknown as AcsSet;

describe("rates per 1,000", () => {
  test("divides by residents or homes, and does the city the same way", () => {
    expect(perThousand(acs, "tract", "big", 20, 16_000, "residents")).toEqual({
      here: 5,
      city: 2,
      per: "residents",
    });
    expect(perThousand(acs, "tract", "big", 8, null, "homes")).toEqual({
      here: 5,
      city: null,
      per: "homes",
    });
  });

  test("gives no rate for places too small to carry one, or missing", () => {
    expect(perThousand(acs, "tract", "park", 5, 100, "residents")).toBeNull();
    expect(
      perThousand(acs, "tract", "nowhere", 5, 100, "residents"),
    ).toBeNull();
  });

  test("picks homes for housing records and residents otherwise", () => {
    expect(perFor("housing")).toBe("homes");
    expect(perFor("health")).toBe("residents");
  });

  test("rounds to what the number can bear", () => {
    expect(rateText(3.14159)).toBe("3.1");
    expect(rateText(31.4)).toBe("31");
    expect(rateText(1234.5)).toBe("1,235");
  });
});
