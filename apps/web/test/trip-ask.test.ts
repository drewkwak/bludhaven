import { describe, expect, test } from "bun:test";
import { fromHere, subwayMapHref, tripOf } from "../src/lib/tripAsk";

describe("tripOf", () => {
  test("from A to B, with the travel words after", () => {
    expect(tripOf("how long does it take to get from Stuyvesant Town to Grand Central by subway")).toEqual({
      from: "Stuyvesant Town",
      to: "Grand Central",
    });
    expect(tripOf("subway from bushwick to midtown?")).toEqual({ from: "bushwick", to: "midtown" });
    expect(tripOf("how far is it from 350 5th Ave to the Barclays Center")).toEqual({
      from: "350 5th Ave",
      to: "the Barclays Center",
    });
  });
  test("to B from A", () => {
    expect(tripOf("best way to commute to Midtown from Astoria")).toEqual({ from: "Astoria", to: "Midtown" });
  });
  test("a trip with the transit word after the place", () => {
    expect(tripOf("how do I get to Grand Central from Astoria by train")).toEqual({
      from: "Astoria",
      to: "Grand Central",
    });
  });
  test("the building on screen", () => {
    expect(fromHere(tripOf("how long to get from here to Grand Central")!.from)).toBe(true);
    expect(fromHere(tripOf("commute from my apartment to Times Square")!.from)).toBe(true);
  });
  test("spans of time and plain questions are not trips", () => {
    expect(tripOf("how did rent go from 2020 to 2025 in bushwick")).toBeUndefined();
    expect(tripOf("crime from january to march in harlem")).toBeUndefined();
    expect(tripOf("is bushwick safe")).toBeUndefined();
    expect(tripOf("nearest subway to 350 5th Ave")).toBeUndefined();
  });
  test("the subway map at a spot", () => {
    expect(subwayMapHref(-73.97, 40.73)).toBe("/?explore=1&layers=subwaymap,boro&z=15.00/40.7300/-73.9700");
  });
});

test("a question judging the way is not a trip (QA-303)", () => {
  expect(tripOf("is it safe to walk from Grand Central to the Empire State Building at night?")).toBeUndefined();
  expect(tripOf("how long to walk from Grand Central to the Empire State Building")).toEqual({
    from: "Grand Central",
    to: "the Empire State Building",
  });
});
