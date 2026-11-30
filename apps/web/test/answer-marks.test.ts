import { expect, test } from "bun:test";
import { paintOverDataset, type AnswerPaint } from "../src/lib/answerMap";
import { viewOfQuery } from "../src/lib/queryView";

const marks: AnswerPaint = {
  kind: "marks",
  marks: [{ lon: -73.94, lat: 40.69 }, null],
  title: "Failing restaurants",
  unit: "2 in Bedford-Stuyvesant",
};

test("a list's marks replace the dataset's own map", () => {
  expect(paintOverDataset(true, marks)).toBe(true);
  expect(paintOverDataset(false, marks)).toBe(false);
  expect(paintOverDataset(true, { kind: "points", points: [[-73.9, 40.7, 1]], title: "x", unit: "y" })).toBe(false);
});

test("a record list about a place selects the place", () => {
  const v = viewOfQuery(
    {
      op: "records",
      entities: [
        { kind: "nta", id: "BK0301" },
        { kind: "nta", id: "BK0302" },
      ],
      time: { kind: "latest" },
      norm: { kind: "raw" },
      measures: [{ dataset: "restaurants", cat: "failing" }],
    },
    {},
  );
  expect(v.sel).toEqual(["nta:BK0301", "nta:BK0302"]);
});
