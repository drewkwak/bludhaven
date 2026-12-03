import { expect, test } from "bun:test";
import type { Places } from "../src/lib/data";
import { parseQuestion } from "../src/lib/parse";
import { placesTyped } from "../src/lib/placeTyped";

const places = {
  tract: {},
  zip: {},
  bbox: {},
  borough: { "1": ["Manhattan", -73.97, 40.78], "3": ["Brooklyn", -73.95, 40.65] },
  nta: {
    BK0301: ["Bedford-Stuyvesant (West)", 1, -73.95, 40.68],
    BK0302: ["Bedford-Stuyvesant (East)", 1, -73.93, 40.68],
    BK0101: ["Williamsburg", 1, -73.96, 40.71],
    MN0401: ["Hell's Kitchen", 1, -73.99, 40.76],
    MN0701: ["Upper West Side-Lincoln Square", 1, -73.98, 40.78],
    MN0702: ["Upper West Side (Central)", 1, -73.97, 40.79],
    MN0703: ["Upper West Side-Manhattan Valley", 1, -73.96, 40.8],
    MN0301: ["Lower East Side", 1, -73.98, 40.71],
    MN0601: ["Stuyvesant Town-Peter Cooper Village", 1, -73.98, 40.73],
  },
} as unknown as Places;

const first = (q: string) => placesTyped(q, places)[0]?.name;

test("a neighborhood typed in any spelling, nickname or part way is the first row", () => {
  for (const q of [
    "bedford-stuy",
    "Bedford Stuy",
    "bed-stuy",
    "bedstuy",
    "Bed Stuy",
    "Bedford-Stuyvesant",
    "bedford stuyvesant",
  ])
    expect(first(q)).toBe("Bedford-Stuyvesant");
  expect(first("williamsb")).toBe("Williamsburg");
  expect(first("hells kit")).toBe("Hell's Kitchen");
  expect(first("UWS")).toBe("Upper West Side");
  expect(first("les")).toBe("Lower East Side");
  expect(first("stuy town")).toBe("Stuyvesant Town-Peter Cooper Village");
  expect(first("brooklyn")).toBe("Brooklyn");
});

test("text that names no place gets no place row", () => {
  for (const q of ["starbucks", "joe's pizza", "be", "350 5th ave", "11216"])
    expect(placesTyped(q, places)).toEqual([]);
});

test("each row's Enter text opens that place", () => {
  for (const q of ["bedford-stuy", "uws", "hells kit", "stuy town", "les", "brooklyn"]) {
    const row = placesTyped(q, places)[0]!;
    const p = parseQuestion(row.go, places);
    expect(p.place?.kind).toBe(row.kind === "Borough" ? "borough" : "nta");
    expect(p.understood).toBe(true);
  }
});

test("after a compare word, the next place is completed and the words before it kept", () => {
  expect(placesTyped("Williamsburg vs bedford-st", places)[0]).toEqual({
    name: "Williamsburg vs Bedford-Stuyvesant",
    kind: "Compare",
    go: "Williamsburg vs Bedford-Stuyvesant",
  });
  expect(placesTyped("rats in Hell's Kitchen versus lower east", places)[0]?.go).toBe("rats in Hell's Kitchen vs Lower East Side");
  // Nothing typed after it yet, or the same place again: no row that would drop the comparison.
  expect(placesTyped("Williamsburg vs ", places)).toEqual([]);
  expect(placesTyped("Williamsburg vs williamsb", places)).toEqual([]);
  const p = parseQuestion(placesTyped("Williamsburg vs bedford-st", places)[0]!.go, places);
  expect(p.compare?.length).toBeGreaterThan(1);
});
