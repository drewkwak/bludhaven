import { describe, expect, test } from "bun:test";
import type { Standout, StandoutArea } from "@bludhaven/schema";
import {
  measureWords,
  shownOf,
  standoutFacts,
  standoutSentence,
} from "../src/lib/standouts";

const base: Standout = {
  m: "rodents.active",
  label: "Rodent inspections: active rat signs",
  dir: 1,
  polarity: "worse",
  year: 2025,
  n: 412,
  rate: 38.2,
  peer_rate: 9.1,
  ratio: 4.2,
  rank: 1,
  of: 54,
  borough: "Brooklyn",
  pct: 99.2,
  z: 4.1,
  z_prev: 3.8,
  q: 0.0001,
  score: 0.7,
};

describe("worth knowing", () => {
  test("a category reads before its dataset", () => {
    expect(measureWords("Rodent inspections: active rat signs")).toBe(
      "active rat signs (Rodent inspections)",
    );
    expect(measureWords("Evictions")).toBe("evictions");
    expect(measureWords("DOB complaints: boiler")).toBe(
      "boiler (DOB complaints)",
    );
    expect(standoutSentence({ ...base, borough: "Bronx" }, "nta")).toContain(
      "of the Bronx's 54",
    );
  });
  test("near the top: the rank in the borough", () => {
    expect(standoutSentence(base, "nta")).toBe(
      "The highest rate of active rat signs (Rodent inspections) of Brooklyn's 54 neighborhoods, 4.2 times the borough's.",
    );
    expect(standoutSentence({ ...base, rank: 3 }, "tract")).toContain(
      "third highest",
    );
  });
  test("further down: times the borough's rate and the city percentile", () => {
    expect(standoutSentence({ ...base, rank: 9, ratio: 12.4 }, "zip")).toBe(
      "12 times Brooklyn's rate of active rat signs (Rodent inspections), higher than 99% of ZIP codes in the city.",
    );
  });
  test("low side", () => {
    expect(
      standoutSentence(
        { ...base, m: "trees", label: "Street trees", dir: -1, ratio: 0.25 },
        "nta",
      ),
    ).toContain("4 times below");
  });
  test("what shows: over the bar, not already on screen, at most three", () => {
    const a: StandoutArea = {
      level: "nta",
      id: "BK0101",
      breaks: [],
      items: [
        base,
        { ...base, m: "nypd.felony", score: 0.9 },
        { ...base, m: "x", score: 0.1 },
        { ...base, m: "a", score: 0.5 },
        { ...base, m: "b", score: 0.5 },
        { ...base, m: "c", score: 0.5 },
      ],
    };
    expect(shownOf(a).map((x) => x.m)).toEqual([
      "rodents.active",
      "nypd.felony",
      "a",
    ]);
    expect(shownOf(a, new Set(["nypd.felony"])).map((x) => x.m)).toEqual([
      "rodents.active",
      "a",
      "b",
    ]);
    expect(shownOf(a, new Set(["nypd"])).map((x) => x.m)).toEqual([
      "rodents.active",
      "nypd.felony",
      "a",
    ]);
    expect(shownOf(null)).toEqual([]);
  });
  test("facts", () => {
    expect(standoutFacts(base)).toBe(
      "412 in 2025 · 38 per 1,000 homes, borough 9.1",
    );
  });
});
