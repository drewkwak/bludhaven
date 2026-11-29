import { describe, expect, test } from "bun:test";
import {
  airRank,
  boroughOfZip,
  heatGroups,
  type EnvSet,
} from "../src/lib/environment";

const set: EnvSet = {
  measures: { pm25: ["Fine particles (PM 2.5)", "Annual mean", "µg/m³"] },
  air: {
    pm25: {
      cd: {
        "101": [
          [2021, 8],
          [2022, 7.5],
        ],
        "301": [[2022, 6.1]],
      },
      city: { nyc: [[2022, 6.5]] },
    },
  },
  cd_names: {
    "101": "Financial District (CD1)",
    "301": "Greenpoint and Williamsburg (CD1)",
  },
  nta_cd: { MN0101: "101", BK0101: "301", BK0102: "301" },
  hvi: { "10451": 5, "11206": 5, "11207": 5, "10301": 2 },
};

describe("environment", () => {
  test("air by district, latest year, with neighborhoods", () => {
    const r = airRank(set, "pm25")!;
    expect(r.year).toBe(2022);
    expect(r.city).toBe(6.5);
    expect(r.rows.map((x) => [x.cd, x.v, x.ntas])).toEqual([
      ["101", 7.5, ["MN0101"]],
      ["301", 6.1, ["BK0101", "BK0102"]],
    ]);
    expect(airRank(set, "no2")).toBeNull();
  });
  test("heat vulnerability groups", () => {
    expect(heatGroups(set)).toEqual([
      {
        level: 5,
        boroughs: [
          ["Brooklyn", ["11206", "11207"]],
          ["Bronx", ["10451"]],
        ],
      },
      { level: 2, boroughs: [["Staten Island", ["10301"]]] },
    ]);
    expect(boroughOfZip("11375")).toBe("Queens");
  });
});
