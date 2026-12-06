import { expect, test } from "bun:test";
import { compareLead, widest } from "../src/lib/compareLead";
import type { MeasureRead } from "../src/lib/placeVerdict";

const m = (key: string, words: string, n: number, rate: number): MeasureRead => ({
  key,
  words,
  n,
  den: (n / rate) * 1000,
  rate,
  city: 10,
  ratio: rate / 10,
  pct: 50,
  among: 180,
  below: 0,
  above: 0,
  ties: 0,
  side: "same",
});
const per = (k: string) => (k === "hpd" ? "home" : "resident");

test("a side-by-side leads with rent, then the renter measure that differs most (QA-103)", () => {
  const facts = [
    [m("nypd.felony", "serious crimes reported", 400, 10), m("nypd.felony", "serious crimes reported", 900, 22)],
    [m("shootings", "shootings", 3, 0.1), m("shootings", "shootings", 40, 0.9)], // too few in one place to lead
    [m("hpd", "housing-code violations", 900, 30), m("hpd", "housing-code violations", 1200, 40)],
  ];
  expect(widest(facts)?.key).toBe("nypd.felony");
  expect(compareLead(["Williamsburg", "Bushwick"], [2450, 1980], facts, per)).toBe(
    "Williamsburg's median rent is $2,450 and Bushwick's $1,980; Bushwick has about 2 times Williamsburg's rate of serious crimes reported per resident.",
  );
});

test("a smaller gap reads as a percentage, and none at all says so", () => {
  const close = [[m("hpd", "housing-code violations", 900, 30), m("hpd", "housing-code violations", 1200, 40)]];
  expect(compareLead(["A", "B"], undefined, close, per)).toBe(
    "B has about 33% more housing-code violations per home than A.",
  );
  const same = [[m("hpd", "housing-code violations", 900, 30), m("hpd", "housing-code violations", 950, 32)]];
  expect(compareLead(["A", "B"], [null, 2000], same, per)).toMatch(
    /^On crime, housing-code violations and rats they are within a quarter/,
  );
  expect(compareLead(["A", "B", "C"], [1, 2, 3], [], per)).toBe("Median rents run $1 in A, $2 in B and $3 in C.");
});

test("asked about one judgment, its first measure that differs leads, in order of weight", () => {
  const facts = [
    [m("nypd.felony", "serious crimes reported", 400, 10), m("nypd.felony", "serious crimes reported", 600, 15)],
    [m("collisions", "pedestrians hurt by cars", 50, 1), m("collisions", "pedestrians hurt by cars", 100, 2)],
  ];
  expect(compareLead(["A", "B"], undefined, facts, per)).toMatch(/pedestrians hurt by cars/);
  expect(compareLead(["A", "B"], undefined, facts, per, "serious crimes reported and pedestrians hurt by cars")).toBe(
    "B has about 50% more serious crimes reported per resident than A.",
  );
});
