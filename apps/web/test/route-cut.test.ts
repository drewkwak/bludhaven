import { describe, expect, test } from "bun:test";
import { cutAsked } from "../src/features/search/route";

describe("one measure cut over a named level (QA-460)", () => {
  test("a rule word over a level is a one-layer stack; a ranking or no level is not", async () => {
    expect(await cutAsked("manhattan neighborhoods with high crime")).toBe(true);
    expect(await cutAsked("zip codes with low income")).toBe(true);
    expect(await cutAsked("neighborhoods with the highest crime")).toBe(false);
    expect(await cutAsked("cheapest neighborhoods in brooklyn")).toBe(false);
    expect(await cutAsked("high crime in manhattan")).toBe(false);
  });
});

describe("a cut against the city with no level (QA-475)", () => {
  test("said outright, it is a cut; a plain where is not", async () => {
    expect(await cutAsked("where are rats below average")).toBe(true);
    expect(await cutAsked("where are there fewer rats than the city")).toBe(true);
    expect(await cutAsked("where is crime high")).toBe(false);
  });
});
