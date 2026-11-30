import { describe, expect, test } from "bun:test";
import { blockOf, formatBbl, isBbl, laneSum, monthIndex, monthOf, ownerKey, ownerShard, parseBbl } from "../src/building";

describe("building files", () => {
  test("BBLs parse from every common spelling and reject the rest", () => {
    expect(parseBbl("1008350041")).toBe("1008350041");
    expect(parseBbl("1-00835-0041")).toBe("1008350041");
    expect(parseBbl("1/835/41")).toBe("1008350041");
    expect(parseBbl("6008350041")).toBeNull();
    expect(parseBbl("1000000041")).toBeNull();
    expect(parseBbl("abc")).toBeNull();
    expect(isBbl("1009720001")).toBe(true);
    expect(formatBbl("1009720001")).toBe("1-00972-0001");
    expect(blockOf("1009720001")).toBe("100972");
  });

  test("months count from January 2000 and round-trip", () => {
    expect(monthIndex(2000, 1)).toBe(0);
    expect(monthIndex(2026, 11)).toBe(322);
    expect(monthOf(322)).toEqual({ year: 2026, month: 11 });
    expect(monthOf(monthIndex(1988, 4))).toEqual({ year: 1988, month: 4 });
  });

  test("lane sums respect the window", () => {
    const packed = [10, 2, 11, 3, 20, 5];
    expect(laneSum(packed)).toBe(10);
    expect(laneSum(packed, 11, 19)).toBe(3);
    expect(laneSum(undefined)).toBe(0);
  });

  test("owner keys ignore punctuation and case, and shards are stable", () => {
    expect(ownerKey("A & B Realty, L.L.C.")).toBe("A AND B REALTY L L C");
    expect(ownerKey("  a and b   realty l l c ")).toBe("A AND B REALTY L L C");
    expect(ownerShard("NYC HOUSING AUTHORITY")).toMatch(/^[0-9a-f]{3}$/);
    expect(ownerShard("NYC HOUSING AUTHORITY")).toBe(ownerShard(ownerKey("nyc housing authority")));
  });
});

describe("report card keys", () => {
  test("measures hang off a lane that exists, and unpack round-trips", async () => {
    const { BUILDING_LANES, LANE_MEASURES, RODENT_ACTIVE, unpack } = await import("../src/building");
    const lanes = new Set<string>(BUILDING_LANES.map((l) => l.key));
    for (const m of LANE_MEASURES) {
      expect(lanes.has(m.lane)).toBe(true);
      expect(m.key.startsWith(`${m.lane}.`)).toBe(true);
    }
    for (const k of RODENT_ACTIVE) expect(k.startsWith("rodent:")).toBe(true);
    expect([...unpack([3, 1, 7, 2])]).toEqual([[3, 1], [7, 2]]);
    expect(unpack(undefined).size).toBe(0);
  });
});
