import { describe, expect, test } from "bun:test";
import { headerNames } from "../src/features/dossier/meta";

describe("a building page's name (QA-206)", () => {
  test("a landmark by its name, with the typed and listed addresses under it", () => {
    expect(headerNames("Empire State Building", "350 5th Avenue", "338 5th Avenue")).toEqual({
      title: "Empire State Building",
      under: "350 5th Avenue · tax lot listed as 338 5th Avenue",
    });
    expect(headerNames("Empire State Building", undefined, "338 5th Avenue")).toEqual({
      title: "Empire State Building",
      under: "338 5th Avenue",
    });
  });
  test("otherwise the typed address over the lot's, or the lot's alone", () => {
    expect(headerNames(undefined, "1 Stuyvesant Oval", "240 1st Avenue")).toEqual({
      title: "1 Stuyvesant Oval",
      under: "Tax lot listed as 240 1st Avenue",
    });
    expect(headerNames(undefined, undefined, "240 1st Avenue")).toEqual({ title: "240 1st Avenue", under: null });
  });
});
