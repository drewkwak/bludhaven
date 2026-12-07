import { describe, expect, test } from "bun:test";
import { cutAsked, rankAsked } from "../src/features/search/route";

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

describe("one measure ranked over a named level (QA-443, QA-478)", () => {
  test("a superlative or a top N over neighborhoods or ZIPs; never tracts or no level", async () => {
    expect(await rankAsked("zip codes with the most shootings")).toBe(true);
    expect(await rankAsked("neighborhoods with the fewest evictions")).toBe(true);
    expect(await rankAsked("census tracts with the most rats")).toBe(false);
    expect(await rankAsked("where are the most rats")).toBe(false);
    expect(await rankAsked("neighborhoods with the lowest income")).toBe(true);
    expect(await rankAsked("rank manhattan neighborhoods by evictions")).toBe(true);
    expect(await rankAsked("most expensive neighborhoods")).toBe(false);
  });
});
