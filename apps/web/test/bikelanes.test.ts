import { describe, expect, test } from "bun:test";
import { laneEffect } from "../src/lib/bikelanes";

const series = (f: (y: number) => number) => new Map(Array.from({ length: 12 }, (_, i) => [2012 + i, f(2012 + i)]));

describe("laneEffect", () => {
  test("a drop after the lane counts only beyond the comparison group's drop", () => {
    const injured = new Map([
      ["T", series((y) => (y < 2017 ? 30 : 15))], // halves after its 2017 lane
      ["C1", series((y) => (y < 2017 ? 30 : 24))], // the city fell 20% anyway
      ["C2", series((y) => (y < 2017 ? 30 : 24))],
      ["small", series(() => 1)],
    ]);
    const lanes = { T: [[2017, 2.5, 0, 0, 0], [2012, 0.2, 1, 0, 0]], small: [[2017, 3, 0, 0, 0]] };
    const out = laneEffect(lanes, injured, { first: 2015, last: 2019 });
    expect(out.control).toBe(2);
    expect(out.rows.map((r) => r.id)).toEqual(["T"]);
    const t = out.rows[0]!;
    expect(t.year).toBe(2017);
    expect(t.km).toBe(2.5);
    expect(Math.round(t.chg)).toBe(-50);
    expect(Math.round(t.ctrlChg)).toBe(-20);
    expect(Math.round(t.diff)).toBe(-30);
    expect(out.better).toBe(1);
  });
});

import { bikeLaneQuery } from "../src/lib/askLocal";
test("bike lane questions", () => {
  expect(bikeLaneQuery("Does a new bike lane reduce crashes?")?.op).toBe("relate");
  expect(bikeLaneQuery("are protected lanes safer")).toBeDefined();
  // QA-26: "bike lanes" alone is about bike lanes (where they went), never Citi Bike trips.
  expect(bikeLaneQuery("bike lanes")?.measures[0]).toMatchObject({ dataset: "bikelanes" });
  expect(bikeLaneQuery("where are the bike lanes")).toBeDefined();
  expect(bikeLaneQuery("bike lanes and rent")).toBeUndefined();
});

test("bike lanes are not Citi Bike", async () => {
  const { DATASET_WORDS } = await import("../src/lib/parse");
  const ds = (q: string) => DATASET_WORDS.find(([re]) => re.test(` ${q} `))?.[1];
  expect(ds("bike lanes")).toBeUndefined();
  expect(ds("bike lane in astoria")).toBeUndefined();
  expect(ds("citi bike trips")).toBe("citibike");
  expect(ds("where can i rent bikes")).toBe("citibike");
});

test("with no comparison group there are no rows, never NaN", () => {
  const injured = new Map([["T", series((y) => (y < 2017 ? 30 : 15))], ["U", series(() => 20)]]);
  const lanes = { T: [[2017, 2.5, 0, 0, 0]], U: [[2016, 2, 0, 0, 0]] };
  const out = laneEffect(lanes, injured, { first: 2015, last: 2019 });
  expect(out.control).toBe(0);
  expect(out.rows).toEqual([]);
});

test("non-residential areas are neither treated nor compared", () => {
  const injured = new Map([["T", series((y) => (y < 2017 ? 30 : 15))], ["C", series(() => 30)], ["PARK", series(() => 0)]]);
  const out = laneEffect({ T: [[2017, 2.5, 0, 0, 0]] }, injured, { first: 2015, last: 2019, keep: (id) => id !== "PARK" });
  expect(out.control).toBe(1);
  expect(out.rows.every((r) => Number.isFinite(r.diff))).toBe(true);
});

test("install years written as strings read as years", () => {
  const injured = new Map([["T", series((y) => (y < 2017 ? 30 : 15))], ["C1", series(() => 30)], ["C2", series(() => 30)]]);
  const out = laneEffect({ T: [["2017", 2.5, 0, 0, 0]] }, injured, { first: 2015, last: 2019 });
  expect(out.rows.map((r) => [r.id, r.year, Math.round(r.diff)])).toEqual([["T", 2017, -50]]);
});
