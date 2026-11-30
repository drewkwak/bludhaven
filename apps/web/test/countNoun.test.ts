import { describe, expect, test } from "bun:test";
import { countNoun } from "../src/lib/countNoun";

describe("countNoun", () => {
  test("a name that starts with a number puts the number last", () => {
    expect(countNoun("311 service requests by type")).toBe("service requests to 311");
    expect(countNoun("311 noise complaints, day and night")).toBe("noise complaints to 311, day and night");
  });
  test("a category says what the count is about", () => {
    expect(countNoun("311 service requests by type", "Noise - Residential")).toBe(
      "service requests to 311 about noise - residential",
    );
  });
  test("other names are only lowercased", () => {
    expect(countNoun("Building permits")).toBe("building permits");
  });
});
