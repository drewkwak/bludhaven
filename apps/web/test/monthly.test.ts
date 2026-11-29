import { expect, test } from "bun:test";
import { clear, measureKey, monthShift, yearToDate, type MonthlyFile } from "../src/lib/monthly";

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
