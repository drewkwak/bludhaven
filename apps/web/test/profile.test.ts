import { describe, expect, test } from "bun:test";
import {
  buildProfile,
  profileQuestion,
  standingWords,
  typicalWords,
  type AroundRow,
  type RankFile,
} from "../src/lib/profile";

const cat = {
  name: (ds: string) =>
    (
      ({
        hpd: "HPD violations",
        fires: "Fires",
        clinic: "Clinics",
        aed: "Defibrillators",
      }) as Record<string, string>
    )[ds],
  domain: (ds: string) =>
    ds === "hpd" ? "housing" : ds === "clinic" ? "health" : "safety",
  domains: [
    { domain: "housing", name: "Housing" },
    { domain: "safety", name: "Safety" },
    { domain: "health", name: "Health" },
  ],
};
const row: AroundRow = {
  hpd: [2025, 900, 700],
  fires: [2025, 3, 4],
  clinic: [2025, 2, null],
  aed: [2025, 9, 9],
  gone: [2025, 5, 5],
};
const rank: RankFile = {
  level: "tract",
  areas: 2325,
  homes: 1800,
  ds: {
    hpd: [99.2, 98.7, 120, 60.5, 1], // far above, clear
    fires: [3.1, 2.4, 9, 4.5, -1], // far below, clear
    clinic: [99.9, null, 0, null, 1], // rare: "it is here", never a standout
    aed: [96, 95.5, 4, 2.1, 0], // high but within chance
  },
};

describe("profile", () => {
  const p = buildProfile(row, rank, cat);
  test("standouts are common, extreme and clear, most extreme first", () => {
    expect(p.standouts.map((x) => x.ds)).toEqual(["hpd", "fires"]);
    expect(p.standouts[0]!.byRate).toBe(true);
  });
  test("the rest groups by theme in catalog order and drops unknown datasets", () => {
    expect(p.groups.map((g) => g.domain)).toEqual(["safety", "health"]);
    expect(p.groups.flatMap((g) => g.items.map((x) => x.ds))).toEqual([
      "aed",
      "clinic",
    ]);
  });
  test("words", () => {
    expect(standingWords(p.standouts[0]!, "tract")).toBe(
      "More than 98% of tracts, for its homes",
    );
    expect(standingWords(p.standouts[1]!, "tract")).toBe(
      "Fewer than 97% of tracts, for its homes",
    );
    expect(typicalWords(p.standouts[0]!, "tract")).toBe(
      "Typical tract: 61 per 1,000 homes",
    );
  });
  test("works without a rank file", () => {
    const q = buildProfile(row, null, cat);
    expect(q.standouts).toEqual([]);
    expect(q.groups.flatMap((g) => g.items).length).toBe(4);
  });
  test("'everything about this tract' takes the selection", () => {
    const s = { sel: ["tract:36047042500"], focus: undefined };
    expect(
      profileQuestion("tell me everything about this tract", s)?.entities,
    ).toEqual([{ kind: "tract", id: "36047042500" }]);
    expect(
      profileQuestion("what's unusual about my neighborhood right now?", {
        sel: [],
        focus: "nta:BK0302",
      })?.entities,
    ).toEqual([{ kind: "nta", id: "BK0302" }]);
    expect(
      profileQuestion("tell me everything about this tract", {
        sel: [],
        focus: undefined,
      }),
    ).toBeUndefined();
    expect(profileQuestion("where did rent rise most", s)).toBeUndefined();
    expect(
      profileQuestion("everything about here", {
        sel: ["tract:1", "tract:2"],
        focus: undefined,
      }),
    ).toBeUndefined();
  });
});

describe("profile weights", () => {
  test("core datasets lead, generated ones at most two after them, archived and stale never", () => {
    const row2: AroundRow = {
      a: [2025, 50, 40],
      b: [2025, 50, 40],
      c: [2025, 50, 40],
      d: [2025, 50, 40],
      e: [2025, 50, 40],
      old: [2018, 50, 40],
    };
    const cell = (
      p: number,
    ): [number, number | null, number, number | null, -1 | 0 | 1] => [
      p,
      null,
      10,
      null,
      1,
    ];
    const rank2: RankFile = {
      level: "tract",
      areas: 100,
      homes: null,
      ds: {
        a: cell(96),
        b: cell(99.9),
        c: cell(99.8),
        d: cell(99.7),
        e: cell(99.6),
        old: cell(99.9),
      },
    };
    const w: Record<string, 0 | 1 | 2> = {
      a: 2,
      b: 1,
      c: 1,
      d: 1,
      e: 0,
      old: 2,
    };
    const p = buildProfile(row2, rank2, {
      name: (d) => d,
      domain: () => "x",
      domains: [{ domain: "x", name: "X" }],
      weight: (d) => w[d]!,
    });
    expect(p.standouts.map((x) => x.ds)).toEqual(["a", "b", "c"]);
  });
});
