import { describe, expect, test } from "bun:test";
import { nearbyCell, nearbyCells } from "../src/buildings/nearby";

describe("nearby grid", () => {
  test("rental buildings only, grouped by cell, rounded", () => {
    const cells = nearbyCells([
      {
        bbl: "1009720001",
        a: "1 EXAMPLE PLACE",
        lon: -73.977612,
        lat: 40.731611,
        u: 8764,
        rs: 8764,
        hpd: 536,
        c: 9,
        rats: 4,
        y: 1945,
      },
      {
        bbl: "1009720002",
        a: null,
        lon: -73.9776,
        lat: 40.7316,
        u: 2,
        rs: null,
        hpd: null,
        c: null,
        rats: null,
        y: null,
      },
    ]);
    expect([...cells.keys()]).toEqual([nearbyCell(-73.977612, 40.731611)]);
    expect(cells.get(nearbyCell(-73.977612, 40.731611))).toEqual([
      ["1009720001", "1 EXAMPLE PLACE", -73.97761, 40.73161, 8764, 8764, 536, 9, 4, 1945],
    ]);
  });
  test("the same cell rule as the web side", () => {
    // apps/web/src/features/dossier/betterNearby.ts: floor(lat / 0.01), floor(-lon / 0.013).
    expect(nearbyCell(-73.9776, 40.7316)).toBe(`${Math.floor(40.7316 / 0.01)}_${Math.floor(73.9776 / 0.013)}`);
  });
});
