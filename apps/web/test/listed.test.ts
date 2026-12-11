import { describe, expect, test } from "bun:test";
import { listedDatasets } from "../src/lib/listed";
import { factsOf } from "../src/features/money/gift";

const at = "2026-12-01T00:00:00Z";
const root: Record<string, { refreshed_at: string; paused?: boolean }> = {
  rent: { refreshed_at: at },
  hpd: { refreshed_at: at },
  geo: { refreshed_at: at },
  around: { refreshed_at: at },
  old: { refreshed_at: at, paused: true },
  tiles: { refreshed_at: at },
};
const names: Record<string, string> = { rent: "Rent", hpd: "HPD", geo: "Geo", around: "Around", old: "Old" };

describe("listedDatasets", () => {
  test("leaves out plumbing, paused and unnamed datasets", () => {
    expect(
      listedDatasets(root, (k) => !!names[k])
        .map(([k]) => k)
        .sort(),
    ).toEqual(["hpd", "rent"]);
  });
  test("the donate page counts the same datasets", () => {
    expect(factsOf(root, (k) => names[k]).datasets).toBe(listedDatasets(root, (k) => !!names[k]).length);
  });
});
