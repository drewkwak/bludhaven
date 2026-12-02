import { describe, expect, test } from "bun:test";
import { exampleLabel, exampleOf, GOALS, goalsFor, questionFor } from "../src/features/guide/goals";
import { sunQuestion } from "../src/lib/askLocal";

describe("guide goals", () => {
  test("each goal fills its blank into a question Ask already answers", () => {
    expect(questionFor("building", "350 5th Ave")).toBe("350 5th Ave");
    expect(questionFor("safe", " Bushwick? ")).toBe("is Bushwick safe");
    expect(questionFor("rent", "Astoria")).toBe("rent in Astoria");
    expect(questionFor("compare", "Williamsburg vs Bushwick")).toBe("Williamsburg vs Bushwick");
    expect(questionFor("any", "rats near 350 5th Ave")).toBe("rats near 350 5th Ave");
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
    expect(goalsFor({ rent: {}, asp: {}, help: {} })).toHaveLength(GOALS.length - 1);
  });
  test("the parking goal shows with the street cleaning set, and its question opens the map", async () => {
    expect(goalsFor({ rent: {} }).map((g) => g.id)).not.toContain("park");
    expect(goalsFor({ asp: {} }).map((g) => g.id)).toContain("park");
    const q = questionFor("park", "1st Ave & E 17th St");
    const { parkingQuestion } = await import("../src/lib/parkAsk");
    const { parkPlace } = await import("../src/lib/parkPlace");
    expect(parkingQuestion(q)).toBe(true);
    expect(parkPlace(q)).toBe("1st Ave & E 17th St");
  });
});

describe("the sunlight goal (QA-118)", () => {
  test("asks a question Ask sends to the building's sunlight", () => {
    const q = questionFor("sun", "1 Stuyvesant Oval, Manhattan");
    expect(q).toBe("how much sun does 1 Stuyvesant Oval, Manhattan get?");
    expect(sunQuestion(q)).toBe(true);
  });
});

describe("a whole question typed into a goal (QA-132)", () => {
  test("is asked as typed, not wrapped in the goal's sentence", () => {
    expect(questionFor("safe", "is it safe to walk home at night near the Empire State Building?")).toBe("is it safe to walk home at night near the Empire State Building");
    expect(questionFor("rent", "What does a studio cost in Astoria")).toBe("What does a studio cost in Astoria");
    expect(questionFor("building", "is 350 5th Ave a good building")).toBe("is 350 5th Ave a good building");
  });
  test("a search near something keeps the goal's subject without the blank's sentence", () => {
    expect(questionFor("rent", "cheap 2 bedroom near the L train")).toBe("cheap 2 bedroom near the L train");
    expect(questionFor("safe", "walking near Penn Station")).toBe("is it safe walking near Penn Station");
  });
  test("a place is still put in the sentence", () => {
    expect(questionFor("safe", "Midtown")).toBe("is Midtown safe");
    // A bare address is the address: it opens that home's report, not the rental verdict.
    expect(questionFor("building", "1 Stuyvesant Oval, Manhattan")).toBe("1 Stuyvesant Oval, Manhattan");
  });
});

test("Free help: on the start page once the help set is published, asking for every kind at the place", () => {
  expect(goalsFor({}).some((g) => g.id === "help")).toBe(false);
  expect(goalsFor({ help: {} }).some((g) => g.id === "help")).toBe(true);
  expect(questionFor("help", "Union Square")).toBe("free help near Union Square");
  expect(questionFor("help", "near me")).toBe("free help near me");
});

test("each goal's button reads, in English, exactly the question it sends", () => {
  for (const g of GOALS) expect({ id: g.id, said: exampleLabel(g) }).toEqual({ id: g.id, said: exampleOf(g) });
});
