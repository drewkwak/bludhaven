// An answer that counts every kind of a dataset (or its catch-all kind) for a question naming
// something else is a wrong number, so the model is sent back (ask/loop).
import { describe, expect, test } from "bun:test";
import type { AskDataset } from "../src/ask/catalog";
import { wholeForPart } from "../src/ask/compile";

const kinds = ["noise", "heat-hot-water", "illegal-parking", "blocked-driveway", "street-condition", "other"];
const ds: AskDataset = {
  id: "311x",
  name: "311 service requests by type",
  noun: "requests",
  kind: "count",
  levels: ["tract"],
  years: [2016, 2025],
  categories: kinds.map((key) => ({ key, label: key === "other" ? "Other" : key })),
  words: ["noise", "311", "complaint", "complaints"],
};

describe("whole dataset for a part", () => {
  test("a thing the dataset's words don't cover is sent back", () => {
    expect(wholeForPart(ds, {}, "fires in the Bronx")).toBeDefined();
  });
  test("the dataset's own words, or words that start like them, are fine", () => {
    expect(wholeForPart(ds, {}, "311 complaints in Flushing")).toBeUndefined();
    expect(wholeForPart(ds, {}, "what do people complain about in Park Slope")).toBeUndefined();
  });
  test("a catch-all kind is sent back unless the question asks for other", () => {
    expect(wholeForPart(ds, { cat: "other" }, "fireworks complaints")).toBeDefined();
    expect(wholeForPart(ds, { cat: "other" }, "other complaints in Astoria")).toBeUndefined();
    expect(wholeForPart(ds, { cat: "noise" }, "helicopter noise")).toBeUndefined();
  });
  test("a split of a few parts, or another script, is left alone", () => {
    expect(wholeForPart({ ...ds, categories: ds.categories.slice(0, 2) }, {}, "fires in the Bronx")).toBeUndefined();
    expect(wholeForPart(ds, {}, "布鲁克林的犯罪率")).toBeUndefined();
  });
});
