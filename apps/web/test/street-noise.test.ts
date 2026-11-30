import { expect, test } from "bun:test";
import { asksStreetNoise, contextNeed, placesHere, withPlace } from "../src/lib/askLocal";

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

test("after an answer about Bushwick, 'my street' at night is Bushwick's (QA-127)", () => {
  const query = {
    op: "trend" as const,
    entities: [
      { kind: "nta" as const, id: "BK0401" },
      { kind: "nta" as const, id: "BK0402" },
    ],
    time: { kind: "series" as const },
    norm: { kind: "raw" as const },
    measures: [{ dataset: "noise311", cat: "night" }],
  };
  const after = { search: { sel: [], focus: undefined, query } };
  expect(placesHere(after.search).map((e) => e.id)).toEqual(["BK0401", "BK0402"]);
  expect(contextNeed("is my street noisy at night", after)).toBeUndefined();
  // A citywide answer on screen is no place.
  const city = {
    search: { sel: [], focus: undefined, query: { ...query, entities: [{ kind: "city" as const, id: "nyc" }] } },
  };
  expect(contextNeed("is my street noisy at night", city)).toBe("place");
});

test("a place in parts on screen ('nta:BK0401+BK0402') is read whole", () => {
  expect(placesHere({ sel: ["nta:BK0401+BK0402"], focus: undefined }).map((e) => e.id)).toEqual(["BK0401", "BK0402"]);
  expect(placesHere({ sel: [], focus: "nta:BK0401+BK0402" }).length).toBe(2);
});

test("the parts of a place selected together are read as here", () => {
  expect(placesHere({ sel: ["nta:BK0401", "nta:BK0402"], focus: undefined }).map((e) => e.id)).toEqual([
    "BK0401",
    "BK0402",
  ]);
  expect(
    contextNeed("is my street noisy at night", { search: { sel: ["nta:BK0401", "nta:BK0402"], focus: undefined } }),
  ).toBeUndefined();
});
