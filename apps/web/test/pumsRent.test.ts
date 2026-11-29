import { describe, expect, test } from "bun:test";
import {
  acsRentCap,
  districtRent,
  PUMS_MEASURES,
  type PumsRentSet,
} from "../src/features/place/pumsRent";

const cell = (v: number | null, m: number | null = 100, n = 200) =>
  [v, m, n] as [number | null, number | null, number];
const set: PumsRentSet = {
  v: 1,
  measures: PUMS_MEASURES,
  labels: {} as PumsRentSet["labels"],
  years: [2019, 2022, 2023, 2024],
  min_sample: 30,
  puma: {
    "2020:04303": {
      2023: [
        cell(2400),
        cell(2900),
        cell(1900),
        cell(2300),
        cell(2800),
        cell(3300),
      ],
      2024: [
        cell(2500),
        cell(3100),
        cell(null, null, 12),
        cell(2400),
        cell(2900),
        cell(3400),
      ],
    },
    "2010:04003": {
      2019: [
        cell(1500),
        cell(1800),
        cell(1200),
        cell(1400),
        cell(1700),
        cell(2000),
      ],
    },
  },
  borough: {},
  city: {
    nyc: {
      2024: [
        cell(1900, 20),
        cell(2400, 40),
        cell(1700),
        cell(1800),
        cell(2100),
        cell(2500),
      ],
    },
  },
  tract_puma: { "36047026500": "04303" },
  nta_puma: { BK0302: "04303" },
};

describe("rent without the cap", () => {
  test("a tract reads its district's latest year, with the city beside", () => {
    const d = districtRent(set, "tract", "36047026500")!;
    expect(d.year).toBe(2024);
    expect(d.here.recent).toEqual([3100, 100, 200]);
    expect(d.city.recent).toEqual([2400, 40, 200]);
  });

  test("a cell below the sample floor reads as missing", () => {
    expect(districtRent(set, "tract", "36047026500")!.here.br0).toBeNull();
  });

  test("a neighborhood maps through nta_puma; an unmapped place gets nothing", () => {
    expect(districtRent(set, "nta", "BK0302")?.puma).toBe("04303");
    expect(districtRent(set, "tract", "36047999999")).toBeNull();
  });

  test("the tract tables' cap follows the estimate's last year", () => {
    expect(acsRentCap(2014)).toBe(2000);
    expect(acsRentCap(2024)).toBe(3500);
  });
});
