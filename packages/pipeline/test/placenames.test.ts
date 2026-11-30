import { expect, test } from "bun:test";
import { lpcPlaces, mergePlaces, norm, poiPlaces, titleCase } from "../src/sets/placenames";

const pt = (x: number, y: number) => ({ type: "Point", coordinates: [x, y] });

test("names read in title case, acronyms kept; mixed-case names are left alone", () => {
  expect(titleCase("GRAND CENTRAL TERMINAL")).toBe("Grand Central Terminal");
  expect(titleCase("JFK AIRPORT")).toBe("JFK Airport");
  expect(titleCase("METROPOLITAN MUSEUM OF ART")).toBe("Metropolitan Museum of Art");
  expect(titleCase("Empire State Building")).toBe("Empire State Building");
  expect(norm("The Metropolitan Museum of Art")).toBe("METROPOLITAN MUSEUM OF ART");
});

test("a complex's parent names the place and carries its member buildings' lots; members aren't names", () => {
  const bins = new Map([
    ["1000001", "1009720001"],
    ["1000002", "1009720010"],
  ]);
  const rows = [
    { name: "STUYVESANT TOWN", type: "1", saf: "G", complex: "519", bin: null, geom: pt(-73.977, 40.731) },
    { name: "STUYVESANT TOWN 270 1 AV", type: "1", saf: "X", complex: "519", bin: "1000001", geom: pt(-73.98, 40.73) },
    {
      name: "STUYVESANT TOWN 1 STUY OVAL",
      type: "1",
      saf: "X",
      complex: "519",
      bin: "1000002.0",
      geom: pt(-73.97, 40.73),
    },
    { name: "EMPIRE STATE BUILDING", type: "13", saf: "N", complex: null, bin: "1015862", geom: pt(-73.9857, 40.7484) },
  ];
  const got = poiPlaces(rows, new Map([...bins, ["1015862", "1008350041"]]));
  expect(got).toEqual([
    { n: "Stuyvesant Town", k: "residential", x: -73.977, y: 40.731, lots: ["1009720001", "1009720010"], s: "poi" },
    { n: "Empire State Building", k: "landmark", x: -73.9857, y: 40.7484, b: "1008350041", s: "poi" },
  ]);
});

test("an LPC landmark and the same place in CommonPlace are one place; short names attach to the official name", () => {
  const lpc = lpcPlaces(
    [
      { bbl: "1012800001", lm: "Grand Central Terminal", build: "Grand Central Terminal", dist: "Individual Landmark" },
      { bbl: "1005220014", lm: "0", build: "The Empire State Bank Building", dist: "NoHo Historic District" },
    ],
    new Map([["1012800001", [-73.9772, 40.7527] as [number, number]]]),
  );
  const poi = poiPlaces(
    [
      {
        name: "GRAND CENTRAL TERMINAL",
        type: "13",
        saf: "G",
        complex: "435",
        bin: "1035381",
        geom: pt(-73.977, 40.7528),
      },
    ],
    new Map([["1035381", "1012800001"]]),
  );
  const { places, unmatched } = mergePlaces(lpc, poi);
  expect(places).toEqual([
    {
      n: "Grand Central Terminal",
      k: "landmark",
      x: -73.9772,
      y: 40.7527,
      b: "1012800001",
      s: "lpc",
      a: ["Grand Central", "Grand Central Station"],
    },
  ]);
  expect(unmatched).toContain("JFK AIRPORT");
});
