import { describe, expect, test } from "bun:test";
import { planTrip, ridesOf, withHomeWalk, type TripGraph } from "../src/lib/tripPlan";
import { isWork, middleOf, sameName, stationNamed } from "../src/lib/tripWhere";
import { tripOf, tripToOf } from "../src/lib/tripAsk";
import type { Station } from "../src/lib/transit";

// Three stations on a line running north (0.01 degrees apart, about 1.1 km), and a fourth across the
// street from the third on another line. Nodes: boarding 0-3, arrival 4-7, then line nodes.
const stations: Station[] = [
  ["A01", "South St", -73.99, 40.7, "A"],
  ["A02", "Middle St", -73.99, 40.71, "A"],
  ["A03", "Union Sq", -73.99, 40.72, "A"],
  ["B03", "14 St-Union Sq", -73.9901, 40.7201, "B"],
];
// line 0: A northbound at stations 0,1,2 (nodes 8,9,10); line 1: B at station 3 (node 11) running to... itself only.
const nodes = [
  0, 0, -1, 0, 1, -1, 0, 2, -1, 0, 3, -1, 1, 0, -1, 1, 1, -1, 1, 2, -1, 1, 3, -1, 2, 0, 0, 2, 1, 0, 2, 2, 0, 2, 3, 1,
];
// [from, to, seconds]: board A at South St (a two-minute wait), ride, alight, change to the street-side station.
const edges = (
  [
    [0, 8, 120],
    [8, 9, 90],
    [9, 10, 90],
    [8, 4, 0],
    [9, 5, 0],
    [10, 6, 0],
    [6, 3, 180],
  ] as const
).flat();
const g: TripGraph = {
  stations,
  nodes,
  edges,
  lines: [
    ["A", "N", "Union Sq"],
    ["B", "S", "Downtown"],
  ],
  walk_m_per_min: 80,
};

describe("trip planning", () => {
  test("walk, ride, walk: door to door with the wait, the line, its direction and stops", () => {
    const p = planTrip(g, [-73.99, 40.6995], [-73.99, 40.7205]);
    expect(p.walkOnly).toBe(false);
    const [r] = ridesOf(p);
    expect(r).toMatchObject({
      route: "A",
      dir: "N",
      toward: "Union Sq",
      board: { id: "A01" },
      alight: { id: "A03" },
      stops: 2,
      min: 3,
    });
    expect(p.steps[0]).toMatchObject({ kind: "walk", to: "South St" });
    expect(p.steps.at(-1)!.kind).toBe("walk");
    const walks = p.steps.filter((x) => x.kind === "walk").reduce((s, x) => s + x.min, 0);
    expect(p.minutes).toBeCloseTo(walks + 2 + 3, 5);
  });
  test("a short trip is on foot", () => {
    const p = planTrip(g, [-73.99, 40.7], [-73.99, 40.701]);
    expect(p.walkOnly).toBe(true);
    expect(ridesOf(p)).toEqual([]);
  });
});

describe("trip words", () => {
  test("work is the saved place", () => {
    expect(["work", "my job", "the office", "to work"].every(isWork)).toBe(true);
    expect(isWork("Workshop Theater")).toBe(false);
  });
  test("a station by its name or a part of it, when that's one place", () => {
    expect(stationNamed(stations, "union square")?.[0]).toBe("A03");
    expect(stationNamed(stations, "Middle Street")?.[0]).toBe("A02");
    expect(stationNamed(stations, "Nowhere")).toBeUndefined();
  });
  test("a trip with only its end named starts here", () => {
    expect(tripToOf("how do I get to work from here")).toBe("work");
    expect(tripToOf("how long does it take to get to 350 5th Ave")).toBe("350 5th Ave");
    expect(tripToOf("commute to Midtown")).toBe("Midtown");
    expect(tripToOf("is it close to the subway")).toBeUndefined();
    expect(tripToOf("rent from 2020 to 2024")).toBeUndefined();
    expect(tripToOf("from Bushwick to Midtown by subway")).toBeUndefined();
  });
});

describe("trip from a home asked about", () => {
  test("living somewhere and the commute from there", () => {
    expect(tripOf("if I live at 1 Stuyvesant Oval how long is my commute to Grand Central?")).toEqual({
      from: "1 Stuyvesant Oval",
      to: "Grand Central",
    });
    expect(tripOf("if I lived at 350 5th Ave, how long would it take to get to Barclays Center")).toEqual({
      from: "350 5th Ave",
      to: "Barclays Center",
    });
    expect(tripOf("we're moving to Astoria, what's the commute to Midtown")).toEqual({ from: "Astoria", to: "Midtown" });
    expect(tripOf("I live in Bushwick and commute to Union Sq")).toEqual({ from: "Bushwick", to: "Union Sq" });
  });
  test("living somewhere with no trip asked is not a trip", () => {
    expect(tripOf("if I live at 1 Stuyvesant Oval is it safe")).toBeUndefined();
  });
});

describe("walk to the station the panel names", () => {
  const plan = {
    minutes: 20,
    walkOnly: false,
    steps: [
      { kind: "walk" as const, min: 5.4, to: "1 Av" },
      { kind: "walk" as const, min: 2, to: "" },
    ],
  };
  test("takes the panel's walk and keeps the total in step", () => {
    const out = withHomeWalk(plan, { name: "1 Av", min: 4 });
    expect(out.steps[0]).toEqual({ kind: "walk", min: 4, to: "1 Av" });
    expect(out.minutes).toBeCloseTo(18.6);
  });
  test("leaves a trip from another station alone", () => {
    expect(withHomeWalk(plan, { name: "3 Av", min: 4 })).toBe(plan);
  });
});

test("a neighborhood typed by its whole name is that neighborhood, not a landmark in its name", () => {
  expect(sameName("Park Slope", "park slope")).toBe(true);
  expect(sameName("Jamaica", " Jamaica ")).toBe(true);
  expect(sameName("Midtown South-Flatiron-Union Square", "Union Square")).toBe(false);
});

test("a neighborhood in parts is planned to from the middle of its parts", () => {
  const nta = { A: ["South", "1", -74, 40.74] as const, B: ["North", "1", -73.98, 40.76] as const };
  const [x, y] = middleOf({ kind: "nta", id: "A+B", center: [-74, 40.74] }, nta);
  expect(x).toBeCloseTo(-73.99);
  expect(y).toBeCloseTo(40.75);
  expect(middleOf({ kind: "nta", id: "A", center: [-74, 40.74] }, nta)).toEqual([-74, 40.74]);
});
