import { describe, expect, test } from "bun:test";
import { parseQuery, serializeQuery } from "@bludhaven/schema";
import { subwayCrimeQuery } from "../src/lib/askLocal";
import { viewOfQuery } from "../src/lib/queryView";
import { rankSubwayCrime, readCat, systemRate, type SubwayCrimeSet } from "../src/lib/subwayCrime";

const cat = (q: string) => {
  const m = subwayCrimeQuery(q)?.measures[0];
  return m && "dataset" in m ? m.cat : undefined;
};

describe("crime by subway station or line, as asked", () => {
  test("the questions people type", () => {
    expect(cat("which subway station has the most crimes")).toBe("station-count-major");
    expect(cat("most dangerous subway station")).toBe("station-rate-major");
    expect(cat("safest subway line")).toBe("line-low-major");
    expect(cat("which subway line has the most crimes")).toBe("line-count-major");
    expect(cat("subway stations with the most violent crime")).toBe("station-count-violent");
    expect(cat("¿Qué estación de metro es la más peligrosa?")).toBe("station-rate-major");
  });
  test("not crime, or not stations", () => {
    expect(subwayCrimeQuery("subway stations in astoria")).toBeUndefined();
    expect(subwayCrimeQuery("which neighborhood has the most crime")).toBeUndefined();
    expect(subwayCrimeQuery("is the subway safe")).toBeUndefined();
  });
});

const SET: SubwayCrimeSet = {
  year: 2025,
  headline: { major: 60, violent: 30, matched_share: 0.95 },
  stations: [
    ["a", "Big", "1 2", 0, 0, 40, 20, 50],
    ["b", "Small", "1", 0, 0, 15, 8, 2],
    ["c", "Tiny", "2", 0, 0, 5, 2, 0.2],
    ["s", "St George", "SIR", 0, 0, 0, 0, 3],
  ],
  lines: [
    ["1", 55, 28, 52, 2],
    ["2", 45, 22, 50.2, 2],
    ["SIR", 0, 0, 3, 1],
  ],
};

describe("ranking stations and lines", () => {
  test("most in total", () => {
    expect(rankSubwayCrime(SET, { grain: "station", order: "count", kind: "major" }).map((r) => r.key)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });
  test("per ride, leaving out stations too small for a rate", () => {
    expect(rankSubwayCrime(SET, { grain: "station", order: "rate", kind: "major" }).map((r) => r.key)).toEqual([
      "b",
      "a",
    ]);
    expect(rankSubwayCrime(SET, { grain: "station", order: "low", kind: "major" }).map((r) => r.key)).toEqual([
      "a",
      "b",
    ]);
  });
  test("leaves out the Staten Island Railway, whose crimes NYPD files elsewhere", () => {
    expect(rankSubwayCrime(SET, { grain: "line", order: "low", kind: "major" }).map((r) => r.key)).not.toContain("SIR");
    expect(rankSubwayCrime(SET, { grain: "station", order: "low", kind: "major" }).map((r) => r.key)).not.toContain("s");
  });
  test("lines and the system rate", () => {
    expect(rankSubwayCrime(SET, { grain: "line", order: "low", kind: "violent" })[0]?.key).toBe("2");
    expect(systemRate(SET, "major")).toBeCloseTo(60 / 52.2);
    expect(readCat("nonsense")).toEqual({ grain: "station", order: "count", kind: "major" });
  });
});

describe("the answer's link and map", () => {
  test("survives the URL and shows the subway, not a layer it has no map for", () => {
    const q = subwayCrimeQuery("safest subway line");
    expect(q).toBeDefined();
    if (!q) return;
    expect(parseQuery(serializeQuery(q))).toEqual(q);
    expect(viewOfQuery(q, { subwaycrime: {} }).layers).toEqual(["subwaymap", "boro"]);
  });
});
