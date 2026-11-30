import { expect, test } from "bun:test";
import { plainCount, plainLane } from "../src/features/dossier/plainLanes";

test("record types read in everyday words, with the count's grammar right", () => {
  expect(plainLane("hpdviol", "HPD violations")).toBe("Housing code violations");
  expect(plainLane("unknown", "Some label")).toBe("Some label");
  expect(plainCount("hpdcomp", "HPD complaints", 1)).toBe("housing problem reported");
  expect(plainCount("hpdcomp", "HPD complaints", 3)).toBe("housing problems reported");
  expect(plainCount("311", "311 calls", 2)).toBe("requests to 311");
});
