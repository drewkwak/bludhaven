// A new building's first tax bills aren't read as apartments lost (QA re-test 54, Via 57 West).
import { expect, test } from "bun:test";
import { youngPeak } from "../src/features/dossier/card";

const st = { first: { year: 2017 }, peak: { year: 2017 } };
test("first bills within five years of being built, at the peak: young", () => {
  expect(youngPeak(st, 2013)).toBe(true);
});
test("an old building, a later peak or no year built: not young", () => {
  expect(youngPeak(st, 1952)).toBe(false);
  expect(youngPeak({ first: { year: 2015 }, peak: { year: 2017 } }, 2013)).toBe(false);
  expect(youngPeak(st, null)).toBe(false);
});
