import { describe, expect, test } from "bun:test";
import { claimsLocal } from "../src/lib/askLocal";
import { CITY_SHAPES, closestShape, isShape, PLACE_SHAPES } from "../src/lib/askShapes";
import { nightNoiseQuestion } from "../src/lib/questions";

/** Answered with no model call: a local route claims it, or night noise opens its own answer. */
const local = (q: string) => claimsLocal(q) || nightNoiseQuestion(q);

describe("the question shapes the app answers from its data", () => {
  test("every shape, filled in, is answered without the model", () => {
    for (const s of PLACE_SHAPES) expect(local(s.ask.replace("{place}", "Bushwick"))).toBe(true);
    for (const s of CITY_SHAPES) expect(local(s.ask)).toBe(true);
  });

  test("a messy question comes back as the closest shape", () => {
    expect(closestShape("is it sketchy around here after dark", "Bushwick")).toBe("is Bushwick safe");
    expect(closestShape("can I sleep with the windows open", "Astoria")).toBe("how noisy is Astoria at night");
    expect(closestShape("are there roaches", "Harlem")).toBe("are there rats in Harlem");
    expect(closestShape("where should a family move")).toBe("safest neighborhoods for families");
    expect(closestShape("what's the vibe", "Astoria")).toBe("what's unusual about Astoria");
    // Nothing points anywhere: no guess.
    expect(closestShape("what time is it")).toBeUndefined();
  });

  test("a filled-in shape is recognized, so it isn't rephrased again", () => {
    expect(isShape("is Bushwick safe")).toBe(true);
    expect(isShape("worst landlords in NYC")).toBe(true);
    expect(isShape("how safe is it")).toBe(false);
  });
});

test("the city's own name is not a topic (QA-173)", () => {
  expect(closestShape("who is the mayor of new york")).toBeUndefined();
  expect(closestShape("which parts of new york are gentrifying")).toBe("which neighborhoods are gentrifying");
});
