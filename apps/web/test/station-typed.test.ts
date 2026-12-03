// A subway station typed by its name opens that station (search, Nov 30).
import { expect, test } from "bun:test";
import { namesNeighborhood, oneStop, stationsTyped, stationWords } from "../src/lib/stationTyped";
import type { StationRow } from "../src/lib/subwayMap";

const R = (id: string, n: string, r: string, x: number, y: number): StationRow => [id, n, r, x, y, [], [], ""];
const rows: StationRow[] = [
  R("38", "86 St", "R", -74.0284, 40.62269),
  R("49", "Avenue J", "Q", -73.9608, 40.62504),
  R("133", "Atlantic Av", "L", -73.9031, 40.67535),
  R("156", "103 St", "B C", -73.96145, 40.79609),
  R("259", "Kew Gardens-Union Tpke", "E F", -73.83101, 40.71444),
  R("261", "Forest Hills-71 Av", "E F M R", -73.84452, 40.72169),
  R("309", "103 St", "1", -73.96838, 40.79945),
  R("395", "103 St", "6", -73.94748, 40.7906),
  R("397", "86 St", "4 5 6", -73.95559, 40.77949),
  R("447", "Flushing-Main St", "7", -73.83003, 40.7596),
  R("611", "Times Sq-42 St", "1 2 3 7 A C E N Q R S W", -73.98675, 40.75467),
  R("617", "Atlantic Av-Barclays Ctr", "2 3 4 5 B D N Q R", -73.97881, 40.68367),
];
const ids = (t: string) => stationsTyped(t, rows).map((h) => h.row[0]);

test("one spelling for station names", () => {
  expect(stationWords("Flushing-Main St")).toBe(stationWords("flushing main street"));
  expect(stationWords("Atlantic Avenue")).toBe("ATLANTIC AV");
  expect(stationWords("103rd Street")).toBe("103 ST");
  expect(stationWords("Times Square")).toBe("TIMES SQ");
});

test("a station's name, however it's spelled, finds it", () => {
  expect(ids("Flushing Main St")).toEqual(["447"]);
  expect(ids("flushing-main street station")).toEqual(["447"]);
  expect(ids("Times Square")).toEqual(["611"]);
  expect(ids("Avenue J")).toEqual(["49"]);
  expect(oneStop(stationsTyped("Flushing Main St", rows))).toBe(true);
});

test("one name at several stations: all of them to pick from, the busiest first", () => {
  expect(ids("Atlantic Av")).toEqual(["617", "133"]);
  expect(ids("103 St")).toEqual(["156", "309", "395"]);
  expect(oneStop(stationsTyped("103 St", rows))).toBe(false);
});

test("a line typed with the name picks among them", () => {
  expect(ids("103 St 6 train")).toEqual(["395"]);
  expect(ids("86 St Q")).toEqual([]);
  expect(ids("86th street 4")).toEqual(["397"]);
  expect(ids("Atlantic Av L")).toEqual(["133"]);
});

test("a question, or too little, is no station", () => {
  expect(ids("rats near Times Square")).toEqual([]);
  expect(ids("is Times Square safe?")).toEqual([]);
  expect(ids("Av")).toEqual([]);
  expect(ids("St")).toEqual([]);
});

test("a neighborhood an NTA name joins with a hyphen is the neighborhood, not its station", () => {
  const ntas = ["Flushing-Willets Point", "St. George-New Brighton", "Jamaica"];
  expect(namesNeighborhood("Flushing", ntas)).toBe(true);
  expect(namesNeighborhood("st george", ntas)).toBe(true);
  expect(namesNeighborhood("Saint George", ntas)).toBe(true);
  expect(namesNeighborhood("Flushing Main St", ntas)).toBe(false);
});
