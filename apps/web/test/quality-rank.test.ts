// ADR 0019: areas the quality step held stay drawn but never lead a rank.
import { describe, expect, test } from "bun:test";
import { CubeFlag, type Cube } from "@bludhaven/schema";
import { slotValues } from "../src/lib/ask";
import { classify, inRank, type Resolved } from "../src/lib/view";
import type { EventFrame } from "../src/lib/eventFrame";

const ids = ["a", "b", "c", "d"];
const cube = (
  value: number[],
  flags: number[],
  moe = value.map(() => 65535),
): Cube => ({
  kind: "slice",
  basis: "nominal",
  dollarYear: 0,
  nAreas: ids.length,
  years: [
    {
      year: 2024,
      value: Uint16Array.from(value),
      moe: Uint16Array.from(moe),
      flags: Uint8Array.from(flags),
    },
  ],
});

describe("held and unreliable areas", () => {
  test("classify keeps their values and marks them out of ranks; top-coded areas still rank", () => {
    const fr = classify(
      "amount",
      [1000, 2000],
      ids,
      cube(
        [3501, 2900, 1200, 900],
        [CubeFlag.topCoded, CubeFlag.unreliable, CubeFlag.held, 0],
      ),
      undefined,
    );
    expect(fr.areas.map((a) => a.value)).toEqual([3501, 2900, 1200, 900]);
    expect(fr.areas.map(inRank)).toEqual([true, false, false, true]);
  });

  test("a count's top names the highest area that may rank, while the total counts every area", () => {
    const area = (value: number, rank: boolean) => ({
      value,
      moe: null,
      top: false,
      xw: false,
      change: null,
      changeMoe: null,
      clear: false,
      k: 0,
      rank,
    });
    const ev = {
      dataset: "bedbugs",
      level: "tract",
      year: 2024,
      period: "2024",
      unit: "infested_units",
      categories: [],
      years: [2024],
      fullYears: [2024],
      rankable: true,
      caveats: [],
      src: { ids: "", series: "", scale: 1 },
      frame: {
        ids,
        breaks: [],
        areas: [
          area(1_659_243, false),
          area(3489, true),
          area(1200, true),
          area(10, true),
        ],
      },
    } as EventFrame;
    const out = slotValues({
      search: { layers: [], steps: [], sel: [] } as never,
      r: {} as Resolved,
      ev,
    });
    expect(out.top).toBe("b");
    expect(out.value).toBe("1,663,942");
  });

  test("a source too coarse for the level names no top at all", () => {
    const area = (value: number) => ({
      value,
      moe: null,
      top: false,
      xw: false,
      change: null,
      changeMoe: null,
      clear: false,
      k: 0,
    });
    const ev = {
      dataset: "influenza",
      level: "tract",
      year: 2024,
      period: "2024",
      unit: "records",
      categories: [],
      years: [2024],
      fullYears: [2024],
      rankable: false,
      caveats: [],
      src: { ids: "", series: "", scale: 1 },
      frame: {
        ids,
        breaks: [],
        areas: [area(1692), area(1692), area(0), area(0)],
      },
    } as EventFrame;
    expect(
      slotValues({
        search: { layers: [], steps: [], sel: [] } as never,
        r: {} as Resolved,
        ev,
      }).top,
    ).toBeUndefined();
  });
});
