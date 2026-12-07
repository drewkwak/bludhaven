import { describe, expect, test } from "bun:test";
import { countSubwayCrime, matchComplex, nameTokens, officePoints, type ComplexPoint } from "../src/sets/subwaycrime";

const C: (ComplexPoint & { day?: number; we?: number })[] = [
  { id: "1", name: "125 St", routes: "4 5 6", x: -73.9376, y: 40.8043, day: 40_000, we: 25_000 },
  { id: "2", name: "125 St", routes: "A B C D", x: -73.9452, y: 40.8111, day: 30_000, we: 20_000 },
  { id: "3", name: "Broadway Junction", routes: "A C J Z L", x: -73.9054, y: 40.6788, day: 20_000, we: 10_000 },
  { id: "4", name: "Times Sq-42 St", routes: "1 2 3 7 N Q R W S", x: -73.9871, y: 40.7553, day: 200_000, we: 150_000 },
  { id: "5", name: "Chambers St", routes: "1 2 3", x: -74.0093, y: 40.7154, day: 15_000, we: 5_000 },
  { id: "6", name: "World Trade Center", routes: "E", x: -74.0099, y: 40.7126, day: 25_000, we: 10_000 },
];

describe("subway crime by station", () => {
  test("names read alike in both lists", () => {
    expect(nameTokens("125 STREET")).toEqual(["125", "st"]);
    expect(nameTokens("125 St")).toEqual(["125", "st"]);
    expect(nameTokens("TIMES SQUARE-42 STREET")).toEqual(["times", "sq", "42", "st"]);
    expect(nameTokens("BROADWAY-EAST NEW YORK")).toEqual(["broadway", "jct"]);
  });
  test("a name picks the station near the point, and the right one of two with the name", () => {
    expect(matchComplex("125 STREET", [-73.9378, 40.8045], C)).toBe("1");
    expect(matchComplex("125 STREET", [-73.945, 40.811], C)).toBe("2");
    expect(matchComplex("TIMES SQUARE-42 STREET", [-73.99, 40.76], C)).toBe("4");
  });
  test("a point at a district office still finds the named station", () => {
    // About 3 km from Times Square.
    expect(matchComplex("TIMES SQUARE-42 STREET", [-73.97, 40.78], C)).toBe("4");
  });
  test("names NYPD writes differently go to the station they mean", () => {
    expect(matchComplex("BROADWAY-EAST NEW YORK", [-73.905, 40.679], C)).toBe("3");
    expect(matchComplex("CHAMBERS STREET-WTC", [-74.0095, 40.713], C)).toBe("6");
  });
  test("a point at a station decides it, whatever name it shares with others", () => {
    const U: ComplexPoint[] = [
      { id: "u", name: "14 St-Union Sq", routes: "4 5 6 L N Q R W", x: -73.9906, y: 40.7357 },
      { id: "s", name: "14 St", routes: "1 2 3", x: -74.0002, y: 40.7377 },
      { id: "a", name: "Atlantic Av-Barclays Ctr", routes: "2 3 4 5 B D N Q R", x: -73.9785, y: 40.6837 },
      { id: "l", name: "Atlantic Av", routes: "L", x: -73.9032, y: 40.6757 },
    ];
    expect(matchComplex("14 STREET", [-74.0001, 40.7378], U)).toBe("s");
    expect(matchComplex("14 STREET", [-73.9905, 40.7358], U)).toBe("u");
    // With no point, a name two complexes share is neither; one NYPD uses for a complex is that one.
    expect(matchComplex("14 STREET", null, U)).toBeNull();
    expect(matchComplex("14 STREET-UNION SQUARE", null, U)).toBe("u");
    expect(matchComplex("ATLANTIC AVENUE", null, U)).toBe("a");
    expect(matchComplex("PACIFIC STREET", null, U)).toBe("a");
    expect(matchComplex("ATLANTIC AVENUE", [-73.9031, 40.6758], U)).toBe("l");
  });
  test("a name two stations share, with no point to choose by, is neither", () => {
    expect(matchComplex("125 STREET", null, C)).toBeNull();
    expect(matchComplex("TIMES SQUARE-42 STREET", null, C)).toBe("4");
  });
  test("a point carrying complaints for many stations is an office: those go by name alone", () => {
    const office: [number, number] = [-73.9375, 40.8042];
    const rows = ["125 STREET", "TIMES SQUARE-42 STREET", "CHAMBERS STREET"].map((station) => ({ ofns: "ROBBERY", station, at: office }));
    expect(officePoints(rows).size).toBe(1);
    const r = countSubwayCrime(rows, C);
    // The office sits on top of one 125 St: the shared name is left unmatched, not counted there.
    expect(r.stations.find((x) => x[0] === "1")?.[5]).toBe(0);
    expect(r.stations.find((x) => x[0] === "4")?.[5]).toBe(1);
    expect(r.headline.matched_share).toBeCloseTo(2 / 3, 2);
  });
  test("no name: the nearest station only when very near", () => {
    expect(matchComplex("", [-73.9054, 40.6789], C)).toBe("3");
    expect(matchComplex("", [-73.8, 40.6], C)).toBeNull();
  });
  test("counts the major felonies, the violent among them, by station and line", () => {
    const r = countSubwayCrime(
      [
        { ofns: "ROBBERY", station: "TIMES SQUARE-42 STREET", at: [-73.987, 40.755] },
        { ofns: "GRAND LARCENY", station: "TIMES SQUARE-42 STREET", at: [-73.987, 40.755] },
        { ofns: "FELONY ASSAULT", station: "125 STREET", at: [-73.9378, 40.8045] },
        { ofns: "PETIT LARCENY", station: "125 STREET", at: [-73.9378, 40.8045] },
        { ofns: "ROBBERY", station: "NOWHERE", at: null },
      ],
      C,
    );
    expect(r.headline).toEqual({ major: 4, violent: 3, matched_share: 0.75 });
    expect(r.stations[0]?.slice(0, 2)).toEqual(["4", "Times Sq-42 St"]);
    expect(r.stations[0]?.[5]).toBe(2);
    expect(r.stations[0]?.[6]).toBe(1);
    // 200,000 × 250 + 150,000 × 115 entries a year.
    expect(r.stations[0]?.[7]).toBe(67.25);
    const six = r.lines.find((l) => l[0] === "6");
    expect(six?.slice(1, 3)).toEqual([1, 1]);
  });
});
