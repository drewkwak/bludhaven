import { expect, test } from "bun:test";
import { asksStreetNoise, contextNeed, withPlace } from "../src/lib/askLocal";

test("'is my street noisy at night' asks which neighborhood, not which building (QA-127)", () => {
  const none = { search: { sel: [], focus: undefined } };
  expect(asksStreetNoise("is my street noisy at night")).toBe(true);
  expect(contextNeed("is my street noisy at night", none)).toBe("place");
  // A neighborhood on screen answers it; the bar doesn't ask.
  expect(
    contextNeed("is my street noisy at night", { search: { sel: ["nta:BK0401"], focus: undefined } }),
  ).toBeUndefined();
  expect(withPlace("is my street noisy at night", "Bushwick")).toBe("is Bushwick noisy at night");
  // Other questions about a street still ask for the building.
  expect(contextNeed("who owns my building", none)).toBe("building");
  expect(asksStreetNoise("is my street safe")).toBe(false);
});

test("'this block' at night is still the building on screen's", () => {
  expect(asksStreetNoise("How noisy is this block at night?")).toBe(false);
});
