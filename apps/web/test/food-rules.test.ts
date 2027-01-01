import { describe, expect, test } from "bun:test";
import { bandOf, codeIn, criticalOf, gradesAsked, groupOf, PLAIN, plainOf, SHARE, tierOf } from "../src/lib/foodRules";

describe("restaurant grade rules", () => {
  test("score bands follow DOHMH: A 0–13, B 14–27, C 28+", () => {
    expect([0, 13, 14, 27, 28, 60].map(bandOf)).toEqual(["A", "A", "B", "B", "C", "C"]);
  });
  test("public health hazards, critical and general items, and other rules", () => {
    expect(tierOf("02B", criticalOf("02B"))).toBe("hazard");
    expect(tierOf("04H", criticalOf("04H"))).toBe("hazard");
    expect(tierOf("04L", criticalOf("04L"))).toBe("critical");
    expect(tierOf("06D", criticalOf("06D"))).toBe("critical");
    expect(tierOf("10F", criticalOf("10F"))).toBe("general");
    expect(tierOf("08A", criticalOf("08A"))).toBe("general");
    expect(tierOf("20-06", false)).toBe("unscored");
    expect(tierOf("19-06", false)).toBe("unscored");
  });
  test("each code falls in a plain group", () => {
    expect(groupOf("02B")).toBe("temp");
    expect(groupOf("04L")).toBe("pests");
    expect(groupOf("08A")).toBe("pests");
    expect(groupOf("06D")).toBe("cleaning");
    expect(groupOf("10F")).toBe("upkeep");
    expect(groupOf("20-04")).toBe("signs");
  });
  test("every plain meaning has both languages, and shares are percentages", () => {
    for (const [c, w] of Object.entries(PLAIN)) {
      expect(w.en.length, c).toBeGreaterThan(5);
      expect(w.es.length, c).toBeGreaterThan(5);
      expect(w["zh-hans"].length, c).toBeGreaterThan(3);
    }
    expect(plainOf("04M", "es")).toBe("Cucarachas vivas");
    expect(plainOf("04M", "zh-hans")).toBe("有活蟑螂");
    expect(plainOf("04M", "en")).toBe("Live roaches");
    expect(plainOf("99Z", "zh-hans")).toBeUndefined();
    for (const v of Object.values(SHARE)) expect(v > 0 && v <= 100).toBe(true);
  });
  test("a violation code is read from how people type it", () => {
    expect(codeIn("what does 02B mean")).toBe("02B");
    expect(codeIn("2b")).toBe("02B");
    expect(codeIn("04-L")).toBe("04L");
    expect(codeIn("10 f")).toBe("10F");
    expect(codeIn("Z9")).toBeUndefined();
  });
  test("questions about grades open the guide; searches for restaurants or homes don't", () => {
    for (const q of [
      "what does 02B mean",
      "what's a bad restaurant score",
      "how are restaurants graded",
      "grade pending",
      "why is 02b on every restaurant",
      "¿qué significa 02B?",
      "¿Cómo califican a los restaurantes?",
    ])
      expect(gradesAsked(q), q).toBe(true);
    for (const q of [
      "restaurants with a C grade in astoria",
      "health grades in astoria",
      "failing restaurants in bushwick",
      "apt 2B",
      "what floor is apartment 4L",
      "the 2 train",
      "is 2b available",
      "pizza near me",
    ])
      expect(gradesAsked(q), q).toBe(false);
  });
});

describe("serious and uncommon citations", () => {
  test("rats are flagged as uncommon; common hazards and general items are not", async () => {
    const { uncommonSerious } = await import("../src/lib/foodRules");
    expect(uncommonSerious("04K", "critical")).toBe(true);
    expect(uncommonSerious("02A", "hazard")).toBe(true);
    expect(uncommonSerious("02B", "hazard")).toBe(false);
    expect(uncommonSerious("10F", "general")).toBe(false);
    expect(uncommonSerious("09A", "general")).toBe(false);
  });
});

describe("serious findings listed first", () => {
  test("pests at the latest inspection, a recent closure, repeats and a C-range score", async () => {
    const { flagsOf } = await import("../src/features/business/words");
    const { criticalOf } = await import("../src/lib/foodRules");
    const actions = {
      0: "Violations were cited in the following area(s).",
      1: "Establishment Closed by DOHMH. Violations were cited in the following area(s) and those requiring immediate action were addressed.",
      2: "Establishment re-opened by DOHMH.",
    };
    const flags = flagsOf(
      [
        ["2026-10-01", "Cycle Inspection / Initial Inspection", 41, null, 0, ["04L", "02G", "10F"]],
        ["2026-03-02", "Cycle Inspection / Reopening Inspection", 0, null, 2, []],
        ["2026-03-01", "Cycle Inspection / Initial Inspection", 60, null, 1, ["02G", "04K"]],
        ["2025-01-10", "Cycle Inspection / Initial Inspection", 20, "B", 0, ["02G"]],
        ["2023-01-10", "Cycle Inspection / Initial Inspection", 9, "A", 0, ["10F"]],
      ],
      actions,
      criticalOf,
    );
    expect(flags.map((f) => f.kind)).toEqual(["closed", "code", "repeat", "score"]);
    expect(flags[0]).toEqual({ kind: "closed", date: "2026-03-01", reopened: "2026-03-02" });
    expect(flags[1]).toEqual({ kind: "code", code: "04L", date: "2026-10-01" });
    expect(flags[2]).toEqual({ kind: "repeat", code: "02G", n: 3, since: "2025-01-10" });
  });
  test("a clean latest inspection and an old closure list nothing", async () => {
    const { flagsOf } = await import("../src/features/business/words");
    const { criticalOf } = await import("../src/lib/foodRules");
    expect(
      flagsOf(
        [
          ["2026-10-01", "Cycle Inspection / Initial Inspection", 9, "A", 0, ["10F"]],
          ["2024-03-01", "Cycle Inspection / Initial Inspection", 60, null, 1, ["04K"]],
        ],
        { 0: "Violations were cited.", 1: "Establishment Closed by DOHMH." },
        criticalOf,
      ),
    ).toEqual([]);
  });
});
