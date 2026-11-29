import { expect, test } from "bun:test";
import { modeYear, yearCandidates, yearMoves } from "../src/lib/yearMoves";

const items = [
  { ds: "a", year: 2025, n: 200, prev: 100 },
  { ds: "b", year: 2025, n: 110, prev: 100 },
  { ds: "c", year: 2024, n: 300, prev: 100 },
  { ds: "d", year: 2025, n: 40, prev: 100 },
  { ds: "e", year: 2025, n: 300, prev: 150 },
];

test("clear one-year changes in the latest year, biggest first", () => {
  expect(yearCandidates(items, 2025).map((x) => x.ds)).toEqual(["d", "a", "e"]);
});

test("a citywide move is not the place's", () => {
  const m = yearMoves(yearCandidates(items, 2025), (ds) => (ds === "e" ? 100 : 0));
  expect(m.map((x) => x.ds)).toEqual(["d", "a"]);
  expect(m[1]).toMatchObject({ pct: 100, city: 0, rel: 2 });
});

test("the year most datasets end on", () => {
  expect(modeYear([2025, 2025, 2026, null, 2024])).toBe(2025);
  expect(modeYear([])).toBe(0);
});
