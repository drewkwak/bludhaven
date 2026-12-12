import { describe, expect, test } from "bun:test";
import { paintOverDataset, type AnswerPaint } from "../src/lib/answerMap";
import { viewOfQuery } from "../src/lib/queryView";
import { paintBreaks, paintFrame, pointsBox } from "../src/lib/answerPaint";
import { envPaint, type EnvSet, airRank, boroughOfZip, heatGroups } from "../src/lib/environment";
import { bivariate, thirds } from "../src/lib/bivariate";
import type { AcsSet } from "@bludhaven/schema";
import { ntaCounts, typicalLine, noStationLine } from "../src/features/place/EventTypical";
import { countChange } from "../src/lib/eventFrame";
import { serviceSpans } from "../src/lib/mark311";
import { cityDays, responseTimes } from "../src/lib/response";

describe("answer-marks", () => {
  const marks: AnswerPaint = {
    kind: "marks",
    marks: [{ lon: -73.94, lat: 40.69 }, null],
    title: "Failing restaurants",
    unit: "2 in Bedford-Stuyvesant",
  };

  test("a list's marks replace the dataset's own map", () => {
    expect(paintOverDataset(true, marks)).toBe(true);
    expect(paintOverDataset(false, marks)).toBe(false);
    expect(paintOverDataset(true, { kind: "points", points: [[-73.9, 40.7, 1]], title: "x", unit: "y" })).toBe(false);
  });

  test("a record list about a place selects the place", () => {
    const v = viewOfQuery(
      {
        op: "records",
        entities: [
          { kind: "nta", id: "BK0301" },
          { kind: "nta", id: "BK0302" },
        ],
        time: { kind: "latest" },
        norm: { kind: "raw" },
        measures: [{ dataset: "restaurants", cat: "failing" }],
      },
      {},
    );
    expect(v.sel).toEqual(["nta:BK0301", "nta:BK0302"]);
  });
});

describe("answerPaint", () => {
  describe("a panel answer's map", () => {
    test("breaks are quantiles at the asked precision, never repeated", () => {
      expect(paintBreaks([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])).toEqual([3, 5, 7, 8, 10]);
      expect(paintBreaks([7.1, 7.1, 7.1, 7.3], 1)).toEqual([7.2]);
      expect(paintBreaks([5])).toEqual([]);
    });
    test("areas use the top of the ramp, so the lowest class is never the no-data color", () => {
      const f = paintFrame({
        kind: "areas",
        level: "nta",
        values: { A: 1, B: 2, C: 3 },
        title: "t",
        unit: "u",
        high: "h",
        low: "l",
      });
      expect(f.ids).toEqual(["A", "B", "C"]);
      expect(f.areas.map((a) => a.k)).toEqual([f.shift, f.shift + 1, f.shift + 2]);
      expect(Math.max(...f.areas.map((a) => a.k))).toBe(6);
    });
    test("points frame their bounds", () => {
      expect(pointsBox([])).toBeUndefined();
      const b = pointsBox([
        [-73.9, 40.7, 1],
        [-73.8, 40.75, 3],
      ])!;
      expect(b[0]).toBeLessThan(-73.9);
      expect(b[3]).toBeGreaterThan(40.75);
    });
    test("air quality paints each neighborhood with its district's value; heat risk paints ZIP codes", () => {
      const set = {
        measures: { pm25: ["Fine particles (PM2.5)", "Annual mean", "µg/m³"] },
        air: { pm25: { cd: { "101": [[2023, 8.4]], "102": [[2023, 6.9]] } } },
        nta_cd: { MN0101: "101", MN0102: "101", MN0201: "102" },
        cd_names: {},
        hvi: { "10001": 3, "10451": 5 },
      } as unknown as EnvSet;
      const air = envPaint(set, "pm25")!;
      expect(air.kind === "areas" && air.level).toBe("nta");
      expect(air.kind === "areas" && air.values).toEqual({ MN0101: 8.4, MN0102: 8.4, MN0201: 6.9 });
      expect(air.title).toBe("Fine particles");
      const heat = envPaint(set, "hvi")!;
      expect(heat.kind === "areas" && heat.level).toBe("zip");
      expect(heat.kind === "areas" && heat.values["10451"]).toBe(5);
    });
  });

  describe("a per-resident rank draws over the dataset's counts", () => {
    const areas = (over?: boolean) => ({
      kind: "areas" as const, level: "nta" as const, values: { a: 1 }, title: "t", unit: "u", high: "h", low: "l",
      frame: { ids: [], areas: [], breaks: [] }, shift: 0, ...(over ? { over } : {}),
    });
    test("only areas marked over, and only while a question is shown", () => {
      expect(paintOverDataset(true, areas(true))).toBe(true);
      expect(paintOverDataset(true, areas())).toBe(false);
      expect(paintOverDataset(false, areas(true))).toBe(false);
      expect(paintOverDataset(true, { kind: "points", points: [], title: "t", unit: "u" })).toBe(false);
      expect(paintOverDataset(true, null)).toBe(false);
    });
  });
});

describe("bivariate", () => {
  describe("bivariate", () => {
    test("thirds cut by rank", () => {
      expect(thirds([1, 2, 3, 4, 5, 6, 7, 8, 9])).toEqual([3, 6]);
      expect(thirds([9, 1, 5])).toEqual([1, 5]);
    });

    test("classes pair each measure's third, a × 3 + b", () => {
      const pairs = Array.from({ length: 9 }, (_, i) => ({ id: `t${i}`, a: i, b: 8 - i }));
      const v = bivariate(pairs, "rent change", "evictions")!;
      expect(v.classes.get("t0")).toBe(2); // low a, high b
      expect(v.classes.get("t4")).toBe(1 * 3 + 1);
      expect(v.classes.get("t8")).toBe(2 * 3 + 0); // high a, low b
      expect(v.counts.reduce((x, y) => x + y, 0)).toBe(9);
      expect(v.counts[2]).toBe(3);
    });

    test("ties at zero stay in one third", () => {
      const pairs = Array.from({ length: 12 }, (_, i) => ({ id: `t${i}`, a: i, b: i < 8 ? 0 : i }));
      const v = bivariate(pairs, "a", "b")!;
      const low = [...v.classes.entries()].filter(([id]) => Number(id.slice(1)) < 8).map(([, k]) => k % 3);
      expect(new Set(low)).toEqual(new Set([0]));
    });

    test("under nine areas there is no view", () => {
      expect(bivariate([{ id: "a", a: 1, b: 1 }], "a", "b")).toBeUndefined();
    });
  });
});

describe("eventTypical", () => {
  const ids = Array.from({ length: 20 }, (_, i) => `MN06${String(i + 1).padStart(2, "0")}`);
  const acs = {
    fields: ["population", "housing_units"],
    tract: {},
    nta: Object.fromEntries(ids.map((id) => [id, [2000, 50, 1000, 20]])),
    zip: {},
    city: { nyc: [8000000, 0, 3500000, 0] },
  } as unknown as AcsSet;

  test("QA-232: a neighborhood's count says whether it is common, per 1,000 homes against the typical neighborhood", () => {
    const by = new Map(ids.map((id, i) => [id, i === 0 ? 241 : 100]));
    const line = typicalLine(acs, by, ["MN0601"], "homes", "heat/hot water");
    expect(line).toBe(
      "About 2.4 times the typical neighborhood's rate of heat/hot water: 241 per 1,000 homes vs 100 typical. The highest of 20 neighborhoods.",
    );
    const low = typicalLine(
      acs,
      new Map(ids.map((id, i) => [id, i === 0 ? 30 : 100 + i])),
      ["MN0601"],
      "homes",
      "heat/hot water",
    );
    expect(low).toContain("Under half the typical neighborhood's rate");
  });

  test("too few people for a rate: the count against the typical neighborhood's count", () => {
    const small = { ...acs, nta: { ...acs.nta, MN0601: [100, 10, 40, 5] } } as unknown as AcsSet;
    const by = new Map(ids.map((id, i) => [id, i === 0 ? 150 : 100]));
    expect(typicalLine(small, by, ["MN0601"], "homes", "heat/hot water")).toBe(
      "Typical neighborhood: 100. This is more than any other neighborhood (by count).",
    );
  });

  test("tract counts are summed into their neighborhoods", () => {
    const by = ntaCounts(
      {
        level: "tract",
        frame: { ids: ["t1", "t2", "t3"], areas: [{ value: 5 }, { value: 7 }, { value: null }] },
      } as never,
      { tract: { t1: ["Tract 1", "MN0601"], t2: ["Tract 2", "MN0601"], t3: ["Tract 3", "MN0602"] } } as never,
    );
    expect([...by]).toEqual([["MN0601", 12]]);
  });
});

describe("eventframe", () => {
  describe("change in a count", () => {
    test("a swing is clear only beyond chance at 90%", () => {
      expect(countChange(100, 130).clear).toBe(true); // 30 > 1.645 * sqrt(230) ≈ 24.9
      expect(countChange(100, 120).clear).toBe(false); // 20 < 24.4
      expect(countChange(4, 8).clear).toBe(false); // small counts need a big swing
      expect(countChange(100, 130).pct).toBeCloseTo(30);
    });
    test("from nothing", () => {
      expect(countChange(0, 5).pct).toBe(Infinity);
      expect(countChange(0, 0).pct).toBe(0);
      expect(countChange(0, 0).clear).toBe(false);
    });
  });
});

describe("mark311", () => {
  const marked = (x: string) => serviceSpans(x).length;

  test("311 as the service is marked", () => {
    expect(marked("1,593 311 requests")).toBe(1);
    expect(marked("311 complaints in 10001")).toBe(1);
    expect(marked("Calls to 311")).toBe(1);
    expect(marked("1,593 requests to 311.")).toBe(1);
    expect(marked("311")).toBe(1);
    expect(marked("All 311 requests, by ZIP code")).toBe(1);
    expect(marked("311's data")).toBe(1);
    expect(marked("311 noise complaints")).toBe(1);
    expect(marked("311 heat and hot-water complaints")).toBe(1);
  });

  test("311 as an address or inside a figure stays plain", () => {
    expect(marked("311 Broadway")).toBe(0);
    expect(marked("311 W 42nd St")).toBe(0);
    expect(marked("in 311 W 42nd St")).toBe(0);
    expect(marked("2,311 requests")).toBe(0);
    expect(marked("$311 a month")).toBe(0);
    expect(marked("3.11 or 311.5")).toBe(0);
    expect(marked("10311")).toBe(0);
    expect(marked("ZIP 10311 requests")).toBe(0);
  });

  test("Spanish names the service before the number", () => {
    expect(marked("12 solicitudes al 311 por código postal")).toBe(1);
    expect(marked("Todo el 311")).toBe(1);
    expect(marked("al 311 Broadway")).toBe(0);
  });
});

describe("no-station", () => {
  test("an area with no station inside names the nearest one and the walk (QA-263)", () => {
    const line = noStationLine(
      "Stuyvesant Town-Peter Cooper Village",
      [-73.977, 40.732],
      [
        ["L06", "1 Av", "L", -73.9819, 40.7307, [], [], "L"],
        ["635", "14 St-Union Sq", "4 5 6 L N Q R W", -73.9903, 40.7347, [], [], "4 5 6"],
      ],
    );
    expect(line).toContain("No station inside Stuyvesant Town-Peter Cooper Village");
    expect(line).toContain("1 Av (L)");
    expect(line).toMatch(/~\d+ min walk/);
    expect(noStationLine("Nowhere", [0, 0], [])).toBeNull();
  });
});

describe("response", () => {
  describe("311 response times", () => {
    test("average days to close, slowest first, small places left out", () => {
      const r = responseTimes(["a", "b", "c", "d"], [1000, 400, 50, null], [5000, 4000, 900, 10]);
      expect(r).toEqual([{ id: "b", days: 10, closed: 400 }, { id: "a", days: 5, closed: 1000 }]);
      expect(cityDays(r)).toBe(6.4);
    });
  });
});

describe("environment", () => {
  const set: EnvSet = {
    measures: { pm25: ["Fine particles (PM 2.5)", "Annual mean", "µg/m³"] },
    air: { pm25: { cd: { "101": [[2021, 8], [2022, 7.5]], "301": [[2022, 6.1]] }, city: { nyc: [[2022, 6.5]] } } },
    cd_names: { "101": "Financial District (CD1)", "301": "Greenpoint and Williamsburg (CD1)" },
    nta_cd: { MN0101: "101", BK0101: "301", BK0102: "301" },
    hvi: { "10451": 5, "11206": 5, "11207": 5, "10301": 2 },
  };

  describe("environment", () => {
    test("air by district, latest year, with neighborhoods", () => {
      const r = airRank(set, "pm25")!;
      expect(r.year).toBe(2022);
      expect(r.city).toBe(6.5);
      expect(r.rows.map((x) => [x.cd, x.v, x.ntas])).toEqual([["101", 7.5, ["MN0101"]], ["301", 6.1, ["BK0101", "BK0102"]]]);
      expect(airRank(set, "no2")).toBeNull();
    });
    test("heat vulnerability groups", () => {
      expect(heatGroups(set)).toEqual([
        { level: 5, boroughs: [["Brooklyn", ["11206", "11207"]], ["Bronx", ["10451"]]] },
        { level: 2, boroughs: [["Staten Island", ["10301"]]] },
      ]);
      expect(boroughOfZip("11375")).toBe("Queens");
    });
  });
});
