import { describe, expect, test } from "bun:test";
import { versusCity } from "../src/lib/rentChange";

describe("rent change against the city (QA-223)", () => {
  test("a fall beside a rise says so, not 'slower'", () => {
    expect(versusCity(-7.9, 19.8)).toMatch(/^while the city's typical tract rose 19\.8%$/);
  });
  test("same direction compares size", () => {
    expect(versusCity(30, 19.8)).toMatch(/^more than the city's typical tract/);
    expect(versusCity(5, 19.8)).toMatch(/^less than/);
  });
  test("close is about the same", () => {
    expect(versusCity(19, 19.8)).toMatch(/^about the same as/);
  });
});
