import { describe, expect, test } from "bun:test";
import { GOALS, goalsFor, questionFor } from "../src/features/guide/goals";
import { sunQuestion } from "../src/lib/askLocal";

describe("guide goals", () => {
  test("each goal fills its blank into a question Ask already answers", () => {
    expect(questionFor("building", "475 Tompkins Ave")).toBe("is 475 Tompkins Ave a good building to rent in?");
    expect(questionFor("safe", " Bushwick? ")).toBe("is Bushwick safe");
    expect(questionFor("rent", "Astoria")).toBe("rent in Astoria");
    expect(questionFor("compare", "Williamsburg vs Bushwick")).toBe("Williamsburg vs Bushwick");
    expect(questionFor("any", "rats near 475 Tompkins Ave")).toBe("rats near 475 Tompkins Ave");
  });
  test("every goal has an example, a label and plain words", () => {
    for (const g of GOALS) {
      expect(g.example.length).toBeGreaterThan(2);
      expect(g.label.length).toBeGreaterThan(2);
      // No agency or Census jargon on the first screen.
      expect(`${g.tab} ${g.short} ${g.hint} ${g.label}`).not.toMatch(/\b(HPD|DOB|ECB|NTA|BBL|tract|ACS|median)\b/i);
    }
  });
  test("the restaurant goal shows only where business pages can open (QA-102)", () => {
    expect(goalsFor({ rent: {}, businesses: {} }).map((g) => g.id)).toContain("food");
    expect(goalsFor({ rent: {} }).map((g) => g.id)).not.toContain("food");
    expect(goalsFor({ rent: {} })).toHaveLength(GOALS.length - 1);
  });
});

describe("the sunlight goal (QA-118)", () => {
  test("asks a question Ask sends to the building's sunlight", () => {
    const q = questionFor("sun", "475 Tompkins Ave, Brooklyn");
    expect(q).toBe("how much sun does 475 Tompkins Ave, Brooklyn get?");
    expect(sunQuestion(q)).toBe(true);
  });
});
