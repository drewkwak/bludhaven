// Spans of time back from today are read as a time, whatever the count or unit, never left unread.
import { describe, expect, test } from "bun:test";
import { readPlan } from "../src/lib/plan/read";

describe("time spans in a search", () => {
  for (const q of [
    "also 25+ spots that got a 311 noise complaint in the last 30 days",
    "noise complaints in the past week",
    "heat complaints in the past few weeks",
    "evictions 2 years ago",
    "rats since 2020",
  ])
    test(q, () => {
      const plan = readPlan(q, {});
      expect(plan.unread).toEqual([]);
      expect(plan.words.some((w) => w.sense?.tag === "time")).toBe(true);
    });
  // Words that only say "lately" are read too; another list may claim them first.
  for (const q of ["noise complaints lately", "rat sightings recently"])
    test(q, () => expect(readPlan(q, {}).unread).toEqual([]));
});
