import { describe, expect, test } from "bun:test";
import { multiRank } from "../src/lib/multiRank";

describe("multiRank", () => {
  const a = {
    key: "a",
    rows: [
      { id: "x", v: 1 },
      { id: "y", v: 2 },
      { id: "z", v: 3 },
      { id: "w", v: 9 },
    ],
  };
  const b = {
    key: "b",
    rows: [
      { id: "x", v: 3 },
      { id: "y", v: 1 },
      { id: "z", v: 2 },
    ],
  };
  test("orders by mean percentile over places with every measure", () => {
    const r = multiRank([a, b], "low");
    expect(r.map((x) => x.id)).toEqual(["y", "x", "z"]);
    expect(r[0]).toEqual({ id: "y", score: 25, vals: [2, 1], pcts: [50, 0] });
    expect(multiRank([a, b], "high")[0]!.id).toBe("z");
  });
  test("ties share a percentile", () => {
    const r = multiRank(
      [
        {
          key: "a",
          rows: [
            { id: "x", v: 1 },
            { id: "y", v: 1 },
            { id: "z", v: 5 },
          ],
        },
      ],
      "low",
    );
    expect(r.map((x) => x.pcts[0])).toEqual([25, 25, 100]);
  });
});
