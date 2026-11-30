import { expect, test } from "bun:test";
import type { Lot } from "@bludhaven/schema/building";
import { reasons, VERDICT_WORDS, verdictOf } from "../src/lib/buildingVerdict";

const m = (year: number) => (year - 2000) * 12 + 3;
/** A lot with `units` homes and, per lane, a count in each of the given years. */
const lot = (a: string, units: number, e: Record<string, [number, number][]>): Lot =>
  ({
    a,
    u: units,
    e: Object.fromEntries(Object.entries(e).map(([k, xs]) => [k, xs.flatMap(([y, n]) => [m(y), n])])),
  }) as Lot;
const neighbors = (lane: Record<string, [number, number][]>) =>
  Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`30000000${i + 10}`, lot(`${i} NEXT ST`, 10, lane)]));

test("a building no worse than its block on any record reads 'Mostly yes', with its reasons", () => {
  const lots = {
    "3000000001": lot("350 5TH AVENUE", 20, { hpdviol: [[2025, 1]] }),
    ...neighbors({ hpdviol: [[2025, 4]], evict: [[2024, 1]] }),
  };
  const v = verdictOf(lots, "3000000001", 2024, 2026)!;
  expect(v.call).toBe("yes");
  expect(VERDICT_WORDS[v.call]).toBe("Mostly yes");
  const r = reasons(v);
  expect(r).toContain("no evictions");
  expect(r).toContain("fewer housing-code violations per home than the rest of its block");
  expect(r).toContain("2024–2026");
});

test("clearly worse on two records reads 'Think twice', naming them", () => {
  const lots = {
    "3000000001": lot("1 BAD AVENUE", 10, {
      hpdviol: [
        [2024, 20],
        [2025, 30],
      ],
      litig: [[2025, 4]],
      hpdcomp: [[2025, 1]],
    }),
    ...neighbors({ hpdviol: [[2025, 2]], litig: [[2025, 1]], hpdcomp: [[2025, 2]] }),
  };
  const v = verdictOf(lots, "3000000001", 2024, 2026)!;
  expect(v.call).toBe("no");
  expect(reasons(v)).toMatch(/^more housing-code violations and housing court cases per home/);
});

test("one or two records are noise, not a verdict", () => {
  const lots = { "3000000001": lot("2 OK ST", 10, { "bedbug.units": [[2025, 2]] }), ...neighbors({}) };
  expect(verdictOf(lots, "3000000001", 2024, 2026)!.lanes.find((l) => l.lane === "bedbug.units")!.side).not.toBe(
    "worse",
  );
});

test("too few neighbors, or no homes on record, says so instead of guessing", () => {
  const alone = { "3000000001": lot("3 LONE ST", 10, { hpdviol: [[2025, 9]] }) };
  const v = verdictOf(alone, "3000000001", 2024, 2026)!;
  expect(v.call).toBe("thin");
  expect(reasons(v)).toContain("too few homes");
  expect(verdictOf({ "3000000001": lot("4 SHOP ST", 0, {}) }, "3000000001", 2024, 2026)!.call).toBe("thin");
});

test("each row says its comparison in words, with no agency names", async () => {
  const { versusWords, LANE_WORDS } = await import("../src/lib/buildingVerdict");
  const lots = {
    "3000000001": lot("1 BAD AVENUE", 10, { hpdviol: [[2025, 15]] }),
    ...neighbors({ hpdviol: [[2025, 1]] }),
  };
  const v = verdictOf(lots, "3000000001", 2024, 2026)!;
  expect(versusWords(v.lanes.find((l) => l.lane === "hpdviol")!)).toBe("about 15 times its block, per home");
  expect(versusWords(v.lanes.find((l) => l.lane === "evict")!)).toBe("none here or on its block");
  for (const w of Object.values(LANE_WORDS)) expect(w).not.toMatch(/\bHPD\b|class [ABC]/);
});

test("a building that is its whole block is compared with the blocks around it, in words that say so", async () => {
  const { nearbyBlocks, versusWords } = await import("../src/lib/buildingVerdict");
  expect(nearbyBlocks("1009720001", 1)).toEqual(["100971", "100973"]);
  expect(nearbyBlocks("1000010001", 2)).toEqual(["100002", "100003"]);
  const lots = {
    "3000000001": lot("1 BAD AVENUE", 10, { hpdviol: [[2025, 15]] }),
    ...neighbors({ hpdviol: [[2025, 1]] }),
  };
  const v = verdictOf(lots, "3000000001", 2024, 2026, "nearby")!;
  expect(v.scope).toBe("nearby");
  expect(reasons(v)).toContain("than the buildings around it");
  expect(versusWords(v.lanes.find((l) => l.lane === "hpdviol")!, "nearby")).toBe("about 15 times nearby buildings, per home");
  expect(versusWords(v.lanes.find((l) => l.lane === "evict")!, "nearby")).toBe("none here or nearby");
});

test("a judgment about a building is a verdict question; a count or a neighborhood question is not", async () => {
  const { verdictQuestion } = await import("../src/lib/askLocal");
  expect(verdictQuestion("is 350 5th Ave a good building to rent in?")).toBe(true);
  expect(verdictQuestion("should I rent at 350 5th Ave")).toBe(true);
  expect(verdictQuestion("any red flags at 1 Stuyvesant Oval")).toBe(true);
  expect(verdictQuestion("is 350 5th Ave in a safe neighborhood")).toBe(false);
  expect(verdictQuestion("how many evictions at 350 5th Ave")).toBe(false);
});

test('asked from a building\'s page, "is this a good building" is about that building (QA-94)', async () => {
  const { lotPlan } = await import("../src/lib/askLocal");
  expect(lotPlan("is this a good building to rent in?", "1009720001")).toEqual({ bbls: ["1009720001"] });
  expect(lotPlan("should I rent here?", "1009720001")).toEqual({ bbls: ["1009720001"] });
  expect(lotPlan("is it a well run building", "1009720001")).toEqual({ bbls: ["1009720001"] });
  expect(lotPlan("is this neighborhood safe", "1009720001")).toBeUndefined();
});
