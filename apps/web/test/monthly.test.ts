import { describe, expect, test } from "bun:test";
import { clear, cubeYears, fullMonth, fullYears, measureKey, monthShift, yearToDate, type MonthlyFile } from "../src/lib/monthly";

const months = ["2024-01", "2024-02", "2024-03", "2024-04", "2025-01", "2025-02", "2025-03", "2025-04"];

test("year to date sums the same months each year", () => {
  const s = [10, 10, 10, 99, 20, 20, 20, 0];
  const y = yearToDate(months, s, "2025-03")!;
  expect(y.through).toBe(3);
  expect(y.now).toBe(60);
  expect(y.last).toBe(30);
  expect(y.pct).toBe(100);
  expect(y.months[0]).toEqual({ m: 1, now: 20, last: 10 });
  expect(y.clear).toBe(true);
});

test("clear needs a gap beyond twice the Poisson spread", () => {
  expect(clear(100, 110)).toBe(false);
  expect(clear(100, 150)).toBe(true);
});

test("the latest month against the same month in earlier years", () => {
  const ms = Array.from({ length: 37 }, (_, i) => `${2022 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`);
  const s = ms.map((_, i) => (i === 36 ? 200 : 100));
  const x = monthShift("count", ms, s, "2025-01")!;
  expect(x.typical).toBe(100);
  expect(x.ratio).toBe(2);
  expect(x.z).toBe(10);
  expect(x.recent.length).toBe(24);
});

test("a category finds its measure; else the primary", () => {
  const f = { primary: "count", measures: { count: { label: "All", city: [] }, "count.felony": { label: "Felony", city: [] }, "count.felony-assault": { label: "Felony Assault", city: [] } } } as unknown as MonthlyFile;
  expect(measureKey(f, "felony")).toBe("count.felony");
  expect(measureKey(f, "Felony Assault")).toBe("count.felony-assault");
  expect(measureKey(f, "felony-assault")).toBe("count.felony-assault");
  expect(measureKey(f, "nope")).toBe("count");
  expect(measureKey(f)).toBe("count");
});

describe("a month still under way is never the latest full month", () => {
  const now = new Date("2026-11-29T15:00:00Z");
  test("the current month steps back", () => expect(fullMonth("2026-11", undefined, now)).toBe("2026-10"));
  test("a watermark inside October steps back to September", () => expect(fullMonth("2026-10", "2026-10-21", now)).toBe("2026-09"));
  test("a watermark on October's last day keeps October", () => expect(fullMonth("2026-10", "2026-10-31", now)).toBe("2026-10"));
  test("an older last_full is kept", () => expect(fullMonth("2026-08", "2026-11-20", now)).toBe("2026-08"));
  test("January steps back into December", () => expect(fullMonth("2027-01", undefined, new Date("2027-01-05T00:00:00Z"))).toBe("2026-12"));
});

test("full calendar years only, so a year in progress never wins", () => {
  const months = ["2023-11", "2023-12", ...Array.from({ length: 12 }, (_, i) => `2024-${String(i + 1).padStart(2, "0")}`), "2025-01", "2025-02"];
  const series = months.map((m) => (m.startsWith("2025") ? 1000 : 10));
  expect(fullYears(months, series, "2025-02")).toEqual([{ year: 2024, n: 120 }]);
  expect(fullYears(months, series, "2024-11")).toEqual([]);
});

test("strict: a category the file doesn't hold has no measure", () => {
  const f = { primary: "count", measures: { count: { label: "All", city: [] }, "count.noise": { label: "Noise", city: [] } } } as unknown as MonthlyFile;
  expect(measureKey(f, "noise", true)).toBe("count.noise");
  expect(measureKey(f, "heat", true)).toBeUndefined();
  expect(measureKey(f, undefined, true)).toBe("count");
});

describe("cubeYears", () => {
  const y = (year: number, v: number[]) => ({ year, value: Uint16Array.from(v) });
  const c = { years: [y(2022, [10, 20, 65535]), y(2023, [5, 5, 5]), y(2024, [1, 1, 1])] } as never;
  const ids = ["BK0101", "MN0201", "BK0102"];
  test("sums every neighborhood through the last full year, skipping missing values", () => {
    expect(cubeYears(c, ids, 2023)).toEqual([{ year: 2022, n: 30 }, { year: 2023, n: 15 }]);
  });
  test("keeps to one borough and applies the cube's scale", () => {
    expect(cubeYears(c, ids, 2023, 2, "BK")).toEqual([{ year: 2022, n: 20 }, { year: 2023, n: 20 }]);
  });
});
