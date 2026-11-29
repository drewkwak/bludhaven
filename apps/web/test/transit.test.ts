import { describe, expect, test } from "bun:test";
import { commuteMinutes, decodeTransit, metresBetween, nearestStations, routesOf, tripMinutes, type TransitFile } from "../src/lib/transit";

// Three stations along a line of latitude, about 1 km apart; 255 = no path.
const lat = 40.75, dLon = 1000 / (111_320 * Math.cos((lat * Math.PI) / 180));
const mins = [0, 5, 9, 5, 0, 255, 9, 255, 0];
const f: TransitFile = {
  stations: [["a", "A St", -74, lat, "1 2"], ["b", "B St", -74 + dLon, lat, "2"], ["c", "C St", -74 + 2 * dLon, lat, "3"]],
  minutes: btoa(String.fromCharCode(...mins)),
  walk_m_per_min: 80,
};

describe("transit", () => {
  const t = decodeTransit(f);
  test("decodes the byte matrix and measures metres", () => {
    expect([...t.m]).toEqual(mins);
    expect(Math.round(metresBetween([-74, lat], [-74 + dLon, lat]))).toBe(1000);
    expect(nearestStations(t, [-74 + 0.1 * dLon, lat], 2).map((s) => s.i)).toEqual([0, 1]);
    expect(routesOf(f.stations[0]!)).toEqual(["1", "2"]);
  });

  test("a trip is walk, ride, walk over the nearest stations, or the whole walk when quicker", () => {
    const at = (k: number): [number, number] => [-74 + k * dLon, lat];
    const ab = tripMinutes(t, at(0), at(1));
    expect(ab.walkOnly).toBe(false);
    expect(ab.minutes).toBe(5);
    // b to c has no path in the matrix; going round through a (5 + 9 plus walks) is slower than walking.
    const bc = tripMinutes(t, at(1), at(2));
    expect(bc.minutes).toBeCloseTo((1000 * 1.3) / 80, 5);
    const short = tripMinutes(t, at(0), at(0.05));
    expect(short.walkOnly).toBe(true);
  });

  test("minutes asked in words", () => {
    expect(commuteMinutes("within 45 minutes of Midtown")).toBe(45);
    expect(commuteMinutes("a 20-min commute")).toBe(20);
    expect(commuteMinutes("near Midtown")).toBeUndefined();
  });
});
