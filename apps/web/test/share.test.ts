import { describe, expect, test } from "bun:test";
import { shareQuery } from "../src/lib/askLocal";
import { pct, shareRows } from "../src/lib/share";

describe("shareRows", () => {
  test("ranks by the share of the asked parts, sums several parts, and drops small places", () => {
    const ids = ["a", "b", "c", "d"];
    const total = [1000, 400, 20, null];
    const poor = [50, 40, 10, 5];
    const dead = [50, 20, 0, 0];
    const rows = shareRows(ids, total, [poor, dead], 100);
    expect(rows.map((r) => r.id)).toEqual(["b", "a"]);
    expect(rows[0]).toEqual({ id: "b", share: 0.15, n: 60, total: 400 });
  });
  test("lowest first when asked", () => {
    expect(
      shareRows(["a", "b"], [100, 100], [[10, 30]], 1, "bottom").map(
        (r) => r.id,
      ),
    ).toEqual(["a", "b"]);
  });
  test("pct keeps a decimal under 10%", () => {
    expect(pct(0.053)).toBe("5.3%");
    expect(pct(0.153)).toBe("15%");
  });
});

describe("shareQuery", () => {
  test("dying trees are poor or dead (blank health), healthy trees are good", () => {
    expect(shareQuery("Where are street trees dying?")?.measures).toEqual([
      { dataset: "share", cat: "trees" },
      { dataset: "trees", cat: "poor" },
      { dataset: "trees", cat: "unknown" },
    ]);
    expect(shareQuery("healthiest trees in Queens")?.measures.slice(1)).toEqual(
      [{ dataset: "trees", cat: "good" }],
    );
  });
  test("tree counts and my block are not shares", () => {
    expect(shareQuery("street trees in Forest Hills")).toBeUndefined();
    expect(shareQuery("are the trees on my block dying")).toBeUndefined();
  });
});
