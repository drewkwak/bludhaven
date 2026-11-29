import { expect, test } from "bun:test";
import { caseSteps, clearCase, recordStep } from "../src/lib/casefile";

test("a typed question's answer replaces the step shown while it was worked out (QA-81)", () => {
  clearCase();
  const q = "does a new bike lane reduce crashes";
  recordStep({ label: "Rent change · New York City · 2020–24", q, via: "typed", search: { q } });
  recordStep({
    label: "Bike lanes + collisions · New York City · latest year",
    q,
    via: "typed",
    search: { q, op: "relate", m: "bikelanes,collisions" },
  });
  expect(caseSteps().map((s) => s.label)).toEqual(["Bike lanes + collisions · New York City · latest year"]);
  // A different question is its own step.
  recordStep({
    label: "Rent · Bushwick · 2020–24",
    q: "rent in bushwick",
    via: "typed",
    search: { q: "rent in bushwick", sel: "nta:BK0401" },
  });
  expect(caseSteps()).toHaveLength(2);
});
