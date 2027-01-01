import { describe, expect, test } from "bun:test";
import type { Standout, StandoutArea, StandoutBlock } from "@bludhaven/schema";
import { lotShown, lotStandoutFacts, lotStandoutSentence, measureWords, peerWords, shownOf, standoutFacts, standoutSentence } from "../src/lib/standouts";

const base: Standout = { m: "rodents.active", label: "Rodent inspections: active rat signs", dir: 1, polarity: "worse", year: 2025, n: 412, rate: 38.2, peer_rate: 9.1,
  ratio: 4.2, rank: 1, of: 54, borough: "Brooklyn", pct: 99.2, z: 4.1, z_prev: 3.8, q: 0.0001, score: 0.7 };

describe("worth knowing", () => {
  test("a category reads before its dataset", () => {
    expect(measureWords("Rodent inspections: active rat signs")).toBe("rodent inspections (active rat signs)");
    expect(measureWords("Evictions")).toBe("evictions");
    expect(measureWords("DOB complaints: boiler")).toBe("DOB complaints (boiler)");
    expect(standoutSentence({ ...base, borough: "Bronx" }, "nta")).toContain("among the Bronx's 54");
  });
  test("near the top: the rank in the borough", () => {
    expect(standoutSentence(base, "nta")).toBe("The highest rate of rodent inspections (active rat signs) among Brooklyn's 54 neighborhoods, 4.2 times the borough's.");
    expect(standoutSentence({ ...base, rank: 3 }, "tract")).toContain("third highest");
  });
  test("further down: times the borough's rate and the city percentile", () => {
    expect(standoutSentence({ ...base, rank: 9, ratio: 12.4 }, "zip")).toBe("12 times Brooklyn's rate of rodent inspections (active rat signs), higher than 99% of ZIP codes in the city.");
  });
  test("low side", () => {
    expect(standoutSentence({ ...base, m: "trees", label: "Street trees", dir: -1, ratio: 0.25 }, "nta")).toContain("4 times below");
  });
  test("what shows: over the bar, not already on screen, at most three", () => {
    const a: StandoutArea = { level: "nta", id: "BK0101", breaks: [], items: [
      base, { ...base, m: "nypd.felony", score: 0.9 }, { ...base, m: "x", score: 0.1 }, { ...base, m: "a", score: 0.5 }, { ...base, m: "b", score: 0.5 }, { ...base, m: "c", score: 0.5 },
    ] };
    expect(shownOf(a).map((x) => x.m)).toEqual(["rodents.active", "nypd.felony", "a"]);
    expect(shownOf(a, new Set(["nypd.felony"])).map((x) => x.m)).toEqual(["rodents.active", "a", "b"]);
    expect(shownOf(a, new Set(["nypd"])).map((x) => x.m)).toEqual(["rodents.active", "nypd.felony", "a"]);
    expect(shownOf(null)).toEqual([]);
  });
  test("facts", () => {
    expect(standoutFacts(base)).toBe("412 in 2025 · 38 per 1,000 homes, borough 9.1");
  });
});

describe("worth knowing for a building (ADR 0020)", () => {
  const lot: Standout = { ...base, m: "hpdviol.c", label: "HPD violations: class C, immediately hazardous", n: 64, rate: 3200, peer_rate: 310, ratio: 10.3, rank: 2, of: 1840,
    peer: { homes: [20, 49], built: [null, 1939] } };
  test("peers in words", () => {
    expect(peerWords({ homes: [20, 49], built: [null, 1939] })).toBe("20 to 49 homes, built before 1940");
    expect(peerWords({ homes: [100, null], built: [1980, null] })).toBe("100 or more homes, built 1980 or later");
    expect(peerWords({ homes: [6, 19], built: [null, null] })).toBe("6 to 19 homes");
  });
  test("the sentence and its numbers", () => {
    expect(lotStandoutSentence(lot)).toBe("The second highest rate of HPD violations (class C, immediately hazardous) among 1,840 Brooklyn buildings with 20 to 49 homes, built before 1940, 10 times theirs.");
    expect(lotStandoutSentence({ ...lot, rank: 40, ratio: 3.1, pct: 99.6 })).toBe("3.1 times the rate of HPD violations (class C, immediately hazardous) of Brooklyn buildings with 20 to 49 homes, built before 1940, higher than 99% of the city's buildings.");
    expect(lotStandoutFacts(lot)).toBe("64 in 2025 · 3,200 per 1,000 homes, buildings like it 310");
  });
  test("what shows for one lot of a block", () => {
    const b: StandoutBlock = { level: "lot", id: "301234", lots: { "3012340001": [lot, { ...lot, m: "x", score: 0.1 }] } };
    expect(lotShown(b, "3012340001").map((x) => x.m)).toEqual(["hpdviol.c"]);
    expect(lotShown(b, "3012340002")).toEqual([]);
  });
});
