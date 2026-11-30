import { describe, expect, test } from "bun:test";
import { paintOverDataset } from "../src/lib/answerMap";
import { paintBreaks, paintFrame, pointsBox } from "../src/lib/answerPaint";
import { envPaint, type EnvSet } from "../src/lib/environment";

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
