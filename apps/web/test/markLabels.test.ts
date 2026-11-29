import { describe, expect, test } from "bun:test";
import { labelSides } from "../src/features/dossier/markLabels";

describe("sale labels on the event strip (QA-109)", () => {
  test("a label near the end turns left, so it never runs into the column headers", () => {
    expect(labelSides([0.2])).toEqual(["right"]);
    expect(labelSides([0.95])).toEqual(["left"]);
  });
  test("two sales close together: the later one keeps its label, the earlier one moves or drops", () => {
    // 58 Elizabeth St: two sales a few years apart near the strip's end overlapped.
    expect(labelSides([0.8, 0.9])).toEqual([null, "left"]);
    expect(labelSides([0.6, 0.9])).toEqual(["right", "left"]);
    expect(labelSides([0.5, 0.55])).toEqual(["left", "right"]);
  });
});
