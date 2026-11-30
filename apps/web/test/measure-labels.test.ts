import { expect, test } from "bun:test";
import { defOf, loadPickable } from "../src/lib/measures";

test("a 311 category with no preset reads in plain words, never 'by type (heat hot water)' (QA-169)", async () => {
  const pick = await loadPickable();
  const label = defOf({ dataset: "311x", cat: "heat-hot-water" }, pick).label;
  expect(label).toBe("Heat and hot water complaints to 311");
  expect(defOf({ dataset: "311x", cat: "illegal-parking" }, pick).label).toBe("Illegal parking complaints to 311");
});
