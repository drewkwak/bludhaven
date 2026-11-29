import { describe, expect, test } from "bun:test";
import { BUILDING_LANES } from "@bludhaven/schema/building";
import { PRESETS } from "@bludhaven/catalog";
import { parseEntities, serializeEntities } from "../src/features/compare/grammar";
import { better, compareCounts, gapSentence, perThousand, rowVerdict, timesText, type Cell } from "../src/features/compare/resolve";

const cell = (v: number, homes: number | null, area: string, grain: Cell["grain"] = "tract"): Cell => ({
  v, per: perThousand(v, homes), base: homes, denom: homes ? "homes" : null, grain, via: grain !== "lot", area: { kind: grain, id: area, name: area },
  window: "2025", typical: null, pctile: null, href: null,
});

describe("compare: entities in the link", () => {
  test("reads lots and areas, drops junk, dedupes and caps at four", () => {
    expect(serializeEntities(parseEntities("lot:1008350041,b:3012340005,tract:36047042500,zip:11216,nta:BK0302"))).toBe(
      "lot:1008350041,lot:3012340005,tract:36047042500,zip:11216",
    );
    expect(parseEntities("lot:1008350041,lot:1008350041")).toHaveLength(1);
    expect(parseEntities("lot:6008350041,lot:1000000041,tract:12345,network:0a1b2c3d4e,zip:90210,lot:")).toEqual([]);
    expect(parseEntities(undefined)).toEqual([]);
  });
});

describe("compare: counts", () => {
  test("rates are per 1,000 homes and need homes", () => {
    expect(perThousand(12, 40)).toBe(300);
    expect(perThousand(12, null)).toBeNull();
    expect(perThousand(12, 0)).toBeNull();
  });

  test("a gap is called only when it beats chance", () => {
    expect(compareCounts(0, 10, 0, 10)).toEqual({ kind: "none" });
    expect(compareCounts(3, 10, 4, 10)).toEqual({ kind: "few", n: 7 });
    // 55 against 45 over equal homes is well inside chance.
    expect(compareCounts(55, 1000, 45, 1000).kind).toBe("even");
    const v = compareCounts(80, 1000, 20, 1000);
    expect(v.kind).toBe("apart");
    if (v.kind === "apart") { expect(v.hi).toBe(0); expect(v.lo).toBe(1); expect(v.times).toBeCloseTo(4); }
  });

  test("exposure matters: the same counts over very different homes are a gap", () => {
    // 50 records over 100 homes against 50 over 1,000 homes: ten times the rate.
    const v = compareCounts(50, 100, 50, 1000);
    expect(v.kind).toBe("apart");
    if (v.kind === "apart") { expect(v.hi).toBe(0); expect(v.times).toBeCloseTo(10); }
    // Without homes the split is even, so the same counts are no gap.
    expect(compareCounts(50, null, 50, null).kind).toBe("even");
  });

  test("polarity picks the better one, and neutral picks none", () => {
    const v = compareCounts(80, 1000, 20, 1000);
    expect(better(v, "worse")).toBe(1);
    expect(better(v, "better")).toBe(0);
    expect(better(v, "neutral")).toBeNull();
    expect(better({ kind: "even" }, "worse")).toBeNull();
  });

  test("rows: same area, mixed grains and missing cells get no gap", () => {
    expect(rowVerdict([cell(10, 100, "A"), cell(10, 100, "A")])).toEqual({ kind: "same-area" });
    expect(rowVerdict([cell(10, 100, "A", "lot"), cell(90, 100, "B")])).toBeNull();
    // A tract against a ZIP: only as rates over the same denominator.
    expect(rowVerdict([cell(10, 1000, "A", "tract"), cell(90, 1000, "B", "zip")])?.kind).toBe("apart");
    expect(rowVerdict([cell(10, null, "A", "tract"), cell(90, null, "B", "zip")])).toBeNull();
    // Two tracts with no denominator: bare counts are not compared.
    expect(rowVerdict([cell(10, null, "A"), cell(90, null, "B")])).toBeNull();
    expect(rowVerdict([cell(10, 100, "A"), null])).toBeNull();
    expect(rowVerdict([cell(10, 100, "A"), cell(90, 100, "B"), cell(1, 1, "C")])).toBeNull();
    expect(rowVerdict([cell(10, 1000, "A"), cell(90, 1000, "B")])?.kind).toBe("apart");
  });

  test("gaps read in words", () => {
    expect(timesText(3.24)).toBe("3.2 times as many");
    expect(timesText(2)).toBe("2 times as many");
    expect(timesText(14.6)).toBe("15 times as many");
    expect(timesText(1.4)).toBe("40% more");
    expect(timesText(Infinity)).toBe("some, against none");
  });
});

describe("compare: gap sentences", () => {
  const row = (label: string, a: number, b: number) => ({ def: { id: "x", label, polarity: "worse" as const, denominator: "homes" as const }, cells: [cell(a, 100, "A", "lot"), cell(b, 100, "B", "lot")] });
  const es = [{ title: "475 Tompkins Avenue" }, { title: "120 Bedford Avenue" }];
  test("names the one with more, keeps acronyms, and says none plainly", () => {
    const v = compareCounts(0, 100, 14, 100);
    if (v.kind !== "apart") throw new Error("expected a gap");
    expect(gapSentence(es, row("HPD violations", 0, 14), v)).toBe("120 Bedford Avenue has 14 HPD violations and 475 Tompkins Avenue has none");
    const w = compareCounts(40, 100, 10, 100);
    if (w.kind !== "apart") throw new Error("expected a gap");
    expect(gapSentence(es, row("Evictions", 40, 10), w)).toBe("475 Tompkins Avenue has 4 times as many evictions per home");
  });
});

describe("compare: the home preset is data the page can read", () => {
  const lanes = new Set<string>(BUILDING_LANES.map((l) => l.key));
  const all = Object.values(PRESETS).flatMap((p) => p.groups.flatMap((g) => g.measures));
  test("every measure has a source, a known lane, and a unique id", () => {
    for (const m of all) {
      expect(!!(m.lane || m.dataset)).toBe(true);
      if (m.lane) expect(lanes.has(m.lane.split(":")[0]!)).toBe(true);
    }
    for (const p of Object.values(PRESETS)) {
      const ids = p.groups.flatMap((g) => g.measures.map((m) => m.id));
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
  test("neutral measures never claim better or worse in their wording", () => {
    for (const m of all.filter((x) => x.polarity === "neutral")) expect(m.label).not.toMatch(/\b(better|worse|safe|dangerous)\b/i);
  });
});
