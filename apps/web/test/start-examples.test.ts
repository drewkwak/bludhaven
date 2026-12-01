// Every example the start page offers is on the golden search list, so a tap on one is graded.
import { expect, test } from "bun:test";
import { CASES } from "../evals/search/cases";
import { GOALS, exampleOf } from "../src/features/guide/goals";

test("each start-page example is a golden search", () => {
  const golden = new Set(CASES.map((c) => c.q));
  for (const g of GOALS) expect(golden.has(exampleOf(g)), exampleOf(g)).toBe(true);
});
