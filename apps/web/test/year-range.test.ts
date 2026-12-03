import { describe, expect, test } from "bun:test";
import { yearRangeQuery } from "../src/lib/yearRange";
import { parseQuestion } from "../src/lib/parse";

const q = (text: string) => yearRangeQuery(parseQuestion(text, undefined), 2026);

describe("yearRangeQuery", () => {
  test("a count over the years named, citywide", () => {
    expect(q("show me the noise complaints from 2016 to 2025")).toMatchObject({
      op: "trend",
      entities: [{ kind: "city", id: "nyc" }],
      time: { kind: "span", from: 2016, to: 2025 },
      measures: [{ dataset: "311x", cat: "noise" }],
    });
  });
  test("every way of writing a range", () => {
    for (const t of [
      "rats 2018-2022",
      "rats between 2018 and 2022",
      "rats from 2018 through 2022",
      "rats 2018 to 2022",
    ])
      expect(q(t)?.time).toEqual({ kind: "span", from: 2018, to: 2022 });
  });
  test("a start alone runs to this year", () => {
    expect(q("evictions from 2019")?.time).toEqual({ kind: "span", from: 2019, to: 2026 });
  });
  test("one year, a change, a ranking or rent are other answers", () => {
    expect(q("noise complaints in 2016")).toBeUndefined();
    expect(q("where did noise complaints rise most since 2016")).toBeUndefined();
    expect(q("most noise complaints from 2016 to 2025")).toBeUndefined();
    expect(q("rent from 2016 to 2025")).toBeUndefined();
  });
});
