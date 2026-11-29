import { describe, expect, test } from "bun:test";
import { addressesIn, asksAboutAddress } from "../src/lib/addresses";
import { lotPlan } from "../src/lib/askLocal";

describe("address questions in the command line", () => {
  test("two addresses are two homes to compare, with or without a compare word", () => {
    const q = "compare 406 Monroe Street with 1200 Bedford Ave";
    expect(addressesIn(q)).toEqual(["406 Monroe Street", "1200 Bedford Ave"]);
    expect(asksAboutAddress(q)).toBe(true);
    expect(lotPlan(q, undefined)).toEqual({ addresses: ["406 Monroe Street", "1200 Bedford Ave"] });
    for (const t of [
      "406 Monroe St vs 1200 Bedford Ave",
      "406 Monroe St or 1200 Bedford Ave?",
      "406 Monroe St and 1200 Bedford Ave",
      "Which is better, 30-12 31st St or 650 W 42nd St",
    ]) {
      expect(asksAboutAddress(t)).toBe(true);
      expect(lotPlan(t, undefined)).toEqual({ addresses: addressesIn(t) });
    }
  });
  test("one address with a question is a question", () => {
    for (const t of [
      "who owns 1 Broadway",
      "650 W 42nd St heat complaints",
      "is 406 Monroe St noisy?",
      "evictions at 30-12 31st Street in Astoria",
      "406 Monroe St schools",
    ])
      expect(asksAboutAddress(t)).toBe(true);
  });
  test("a bare address stays with the address search", () => {
    for (const t of [
      "406 Monroe St",
      "450 Grand St Brooklyn",
      "406 Monroe Street, Brooklyn, NY 11216",
      "30-12 31st St Apt 3B",
      "120 Broadway, New York",
      "1 Broadway.",
    ])
      expect(asksAboutAddress(t)).toBe(false);
  });
  test("questions with no address are not address questions", () => {
    for (const t of [
      "median rent in Bushwick",
      "rent from 2019 to 2024 in Harlem",
      "311 complaints on Main St",
      "Astoria vs Long Island City",
    ])
      expect(asksAboutAddress(t)).toBe(false);
  });
});
