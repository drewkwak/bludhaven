import { describe, expect, test } from "bun:test";
import { GOALS, questionFor } from "../src/features/guide/goals";

describe("guide goals", () => {
  test("each goal fills its blank into a question Ask already answers", () => {
    expect(questionFor("building", "406 Monroe St")).toBe("is 406 Monroe St a good building to rent in?");
    expect(questionFor("safe", " Bushwick? ")).toBe("is Bushwick safe");
    expect(questionFor("rent", "Astoria")).toBe("rent in Astoria");
    expect(questionFor("compare", "Williamsburg vs Bushwick")).toBe("Williamsburg vs Bushwick");
    expect(questionFor("any", "rats near 406 Monroe St")).toBe("rats near 406 Monroe St");
  });
  test("every goal has an example, a label and plain words", () => {
    for (const g of GOALS) {
      expect(g.example.length).toBeGreaterThan(2);
      expect(g.label.length).toBeGreaterThan(2);
      // No agency or Census jargon on the first screen.
      expect(`${g.tab} ${g.short} ${g.hint} ${g.label}`).not.toMatch(/\b(HPD|DOB|ECB|NTA|BBL|tract|ACS|median)\b/i);
    }
  });
});
