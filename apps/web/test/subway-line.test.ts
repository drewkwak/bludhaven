import { describe, expect, test } from "bun:test";
import { affordableQuery, claimsLocal } from "../src/lib/askLocal";
import { lineAsked, lineStations, walkToLine } from "../src/lib/subwayLine";
import type { Station } from "../src/lib/transit";
import { questionFor } from "../src/features/guide/goals";

describe("a subway line named in a question (QA-129)", () => {
  test("reads the line, not an article", () => {
    expect(lineAsked("cheap 2 bedroom near the L train")).toBe("L");
    expect(lineAsked("cheap rent on the 7 line")).toBe("7");
    expect(lineAsked("affordable studio near the G")).toBe("G");
    expect(lineAsked("cheap places by the A train")).toBe("A");
    expect(lineAsked("can I take a train to work")).toBeUndefined();
    expect(lineAsked("cheap rent near the park")).toBeUndefined();
  });

  test("a place to rent near a line is the cheapest-neighborhoods rank, answered without Ask", () => {
    expect(affordableQuery("cheap 2 bedroom near the L train")?.measures[0]).toMatchObject({ dataset: "rent" });
    expect(claimsLocal("cheap 2 bedroom near the L train")).toBe(true);
    expect(claimsLocal("cheap apartment near Prospect Park")).toBe(true);
    expect(affordableQuery("is my apartment cheap")).toBeUndefined();
  });

  test("the walk to a line's nearest station", () => {
    const st: Station[] = [
      ["L01", "Bedford Av", -73.957, 40.717, "L"],
      ["G29", "Metropolitan Av", -73.951, 40.712, "G"],
    ];
    const stops = lineStations(st, "L");
    expect(stops.map((s) => s[1])).toEqual(["Bedford Av"]);
    const w = walkToLine(stops, [-73.957, 40.72], 80)!;
    expect(w.station).toBe("Bedford Av");
    expect(w.minutes).toBeGreaterThan(4);
    expect(w.minutes).toBeLessThan(6);
  });

  test("the guide keeps a whole rent question as typed", () => {
    expect(questionFor("rent", "cheap 2 bedroom near the L train")).toBe("cheap 2 bedroom near the L train");
    expect(questionFor("rent", "Astoria")).toBe("rent in Astoria");
  });
});
