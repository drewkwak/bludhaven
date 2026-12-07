import { describe, expect, test } from "bun:test";
import { BUILDING_LANES } from "@bludhaven/schema/building";
import { PRESETS } from "@bludhaven/catalog";
import { frameOf, meters } from "../src/features/compare/mapframe";
import { districtOf, isNegative, metersApart, nearestSchools, periodYear, pickWorth, worthSkip, type SchoolRow, type WorthPick } from "../src/features/compare/extras";
import { worldX, worldY } from "../src/features/poster/geometry";
import {
  parseEntities,
  serializeEntities,
} from "../src/features/compare/grammar";
import {
  highlights,
  outcome,
  sectionMark,
} from "../src/features/compare/digest";
import { femaOf, femaRank, femaText, safer, stormOf, stormRank, stormText, floodLede } from "../src/features/compare/flood";
import {
  better,
  compareCounts,
  gapSentence,
  perThousand,
  rowVerdict,
  timesText,
  type Cell,
} from "../src/features/compare/resolve";

const cell = (
  v: number,
  homes: number | null,
  area: string,
  grain: Cell["grain"] = "tract",
): Cell => ({
  v,
  per: perThousand(v, homes),
  base: homes,
  denom: homes ? "homes" : null,
  grain,
  via: grain !== "lot",
  area: { kind: grain, id: area, name: area },
  window: "2025",
  typical: null,
  pctile: null,
  href: null,
});

describe("compare: entities in the link", () => {
  test("reads lots and areas, drops junk, dedupes and caps at four", () => {
    expect(
      serializeEntities(
        parseEntities(
          "lot:1008350041,b:3012340005,tract:36047042500,zip:11216,nta:BK0302",
        ),
      ),
    ).toBe("lot:1008350041,lot:3012340005,tract:36047042500,zip:11216");
    expect(parseEntities("lot:1008350041,lot:1008350041")).toHaveLength(1);
    expect(
      parseEntities(
        "lot:6008350041,lot:1000000041,tract:12345,network:0a1b2c3d4e,zip:90210,lot:",
      ),
    ).toEqual([]);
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
    if (v.kind === "apart") {
      expect(v.hi).toBe(0);
      expect(v.lo).toBe(1);
      expect(v.times).toBeCloseTo(4);
    }
  });

  test("exposure matters: the same counts over very different homes are a gap", () => {
    // 50 records over 100 homes against 50 over 1,000 homes: ten times the rate.
    const v = compareCounts(50, 100, 50, 1000);
    expect(v.kind).toBe("apart");
    if (v.kind === "apart") {
      expect(v.hi).toBe(0);
      expect(v.times).toBeCloseTo(10);
    }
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
    expect(rowVerdict([cell(10, 100, "A"), cell(10, 100, "A")])).toEqual({
      kind: "same-area",
    });
    expect(
      rowVerdict([cell(10, 100, "A", "lot"), cell(90, 100, "B")]),
    ).toBeNull();
    // A tract against a ZIP: only as rates over the same denominator.
    expect(
      rowVerdict([cell(10, 1000, "A", "tract"), cell(90, 1000, "B", "zip")])
        ?.kind,
    ).toBe("apart");
    expect(
      rowVerdict([cell(10, null, "A", "tract"), cell(90, null, "B", "zip")]),
    ).toBeNull();
    // Two tracts with no denominator: bare counts are not compared.
    expect(rowVerdict([cell(10, null, "A"), cell(90, null, "B")])).toBeNull();
    expect(rowVerdict([cell(10, 100, "A"), null])).toBeNull();
    expect(
      rowVerdict([cell(10, 100, "A"), cell(90, 100, "B"), cell(1, 1, "C")]),
    ).toBeNull();
    expect(rowVerdict([cell(10, 1000, "A"), cell(90, 1000, "B")])?.kind).toBe(
      "apart",
    );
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
  const row = (label: string, a: number, b: number) => ({
    def: {
      id: "x",
      label,
      polarity: "worse" as const,
      denominator: "homes" as const,
    },
    cells: [cell(a, 100, "A", "lot"), cell(b, 100, "B", "lot")],
  });
  const es = [
    { title: "350 5th Avenue" },
    { title: "120 Bedford Avenue" },
  ];
  test("names the one with more, keeps acronyms, and says none plainly", () => {
    const v = compareCounts(0, 100, 14, 100);
    if (v.kind !== "apart") throw new Error("expected a gap");
    expect(gapSentence(es, row("HPD violations", 0, 14), v)).toBe(
      "120 Bedford Avenue has 14 HPD violations and 350 5th Avenue has none",
    );
    const w = compareCounts(40, 100, 10, 100);
    if (w.kind !== "apart") throw new Error("expected a gap");
    expect(gapSentence(es, row("Evictions", 40, 10), w)).toBe(
      "350 5th Avenue has 4 times as many evictions per home",
    );
  });
});

describe("compare: the home preset is data the page can read", () => {
  const lanes = new Set<string>(BUILDING_LANES.map((l) => l.key));
  const all = Object.values(PRESETS).flatMap((p) =>
    p.groups.flatMap((g) => g.measures),
  );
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
    for (const m of all.filter((x) => x.polarity === "neutral"))
      expect(m.label).not.toMatch(/\b(better|worse|safe|dangerous)\b/i);
  });
});

describe("compare: what stands out", () => {
  const titles = ["350 5th Avenue", "120 Bedford Avenue"];
  const def = (
    label: string,
    polarity: "worse" | "better" | "neutral" = "worse",
  ) => ({ id: label, label, polarity });
  const lot = (a: number, b: number, ha = 8, hb = 8) => ({
    def: def("HPD violations"),
    cells: [cell(a, ha, "A", "lot"), cell(b, hb, "B", "lot")],
  });
  const area = (
    label: string,
    a: number,
    b: number,
    polarity: "worse" | "better" | "neutral" = "worse",
  ) => ({
    def: def(label, polarity),
    cells: [
      { ...cell(a, 1000, "A"), denom: "residents" as const },
      { ...cell(b, 1000, "B"), denom: "residents" as const },
    ],
  });

  test("only gaps beyond chance differ; ties and shared areas fold", () => {
    expect(outcome(lot(19, 0)).differs).toBe(true);
    expect(outcome(lot(6, 5)).differs).toBe(false);
    expect(
      outcome({
        def: def("Shootings"),
        cells: [cell(10, 100, "A"), cell(10, 100, "A")],
      }).differs,
    ).toBe(false);
  });

  test("a building's own records read as counts", () => {
    const [h] = highlights([lot(19, 0)], titles, 0);
    expect(h).toMatchObject({
      tone: "worse",
      text: "19 HPD violations in the last 12 months; 120 Bedford Avenue has none",
    });
    expect(highlights([lot(19, 0)], titles, 1)[0]).toMatchObject({
      tone: "better",
      text: "No HPD violations in the last 12 months; 350 5th Avenue has 19",
    });
  });

  test("buildings of different sizes say so, and give the rate per home", () => {
    const [h] = highlights([lot(40, 50, 10, 200)], titles, 0);
    expect(h!.text).toBe(
      "40 HPD violations in the last 12 months across 10 homes; 120 Bedford Avenue has 50 across 200 homes, 16 times the rate per home",
    );
  });

  test("area figures read as rates against the other place", () => {
    expect(
      highlights([area("Felony complaints", 80, 20)], titles, 0)[0]!.text,
    ).toBe(
      "4 times as many felony complaints nearby as at 120 Bedford Avenue (80 against 20 per 1,000 residents)",
    );
    expect(
      highlights([area("Felony complaints", 80, 20)], titles, 1)[0]!.text,
    ).toBe(
      "Fewer felony complaints nearby than at 350 5th Avenue (20 against 80 per 1,000 residents)",
    );
    expect(highlights([area("Crashes", 140, 100)], titles, 0)[0]!.text).toBe(
      "40% more crashes nearby than at 120 Bedford Avenue (140 against 100 per 1,000 residents)",
    );
    // More trees is better, and a neutral measure is never a highlight.
    expect(
      highlights([area("Street trees", 80, 20, "better")], titles, 0)[0]!.tone,
    ).toBe("better");
    expect(highlights([area("Arrests", 80, 20, "neutral")], titles, 0)).toEqual(
      [],
    );
  });

  test("worst first, capped, and only for two places", () => {
    const rows = [
      area("Felony complaints", 80, 20),
      area("Shootings", 300, 30),
      area("Crashes", 150, 50),
      area("Noise", 400, 100),
      lot(0, 30),
    ];
    const hs = highlights(rows, titles, 0);
    expect(hs.map((h) => h.tone)).toEqual([
      "worse",
      "worse",
      "worse",
      "better",
    ]);
    expect(hs[0]!.text).toMatch(/^10 times as many shootings/);
    expect(highlights(rows, [...titles, "C"], 0)).toEqual([]);
  });

  test("a section leans to the place ahead on most of its gaps", () => {
    expect(
      sectionMark(
        [area("X", 80, 20), area("Y", 90, 20), area("Z", 99, 20), lot(0, 30)],
        2,
      ),
    ).toEqual({ kind: "lean", who: 1, wins: 3, of: 4 });
    expect(
      sectionMark([area("X", 80, 20), area("Y", 90, 20), lot(0, 30)], 2),
    ).toEqual({ kind: "mixed" });
    expect(sectionMark([area("X", 80, 20), area("Y", 20, 80)], 2)).toEqual({
      kind: "mixed",
    });
    expect(sectionMark([lot(6, 5)], 2)).toEqual({ kind: "even" });
    expect(sectionMark([area("X", 80, 20)], 3)).toEqual({ kind: "none" });
  });
});

describe("compare: flood risk", () => {
  test("FEMA zones by tier and the stormwater scenarios in words", () => {
    expect(femaRank("VE")).toBeLessThan(femaRank("AE"));
    expect(femaRank("AE")).toBe(femaRank("AO"));
    expect(femaRank("0.2%")).toBeLessThan(femaRank(null));
    expect(femaText("AE").head).toBe("100-year floodplain (AE)");
    // A campus the surge reached at some buildings only (QA-207).
    expect(femaText(null, "part").sub).toContain("reached some of its buildings");
    expect(stormRank(null)).toBe(4);
    expect(stormRank([0, 1, 2, 2])).toBe(1);
    expect(stormText([0, 0, 1, 2]).head).toBe(
      "Floods in a moderate downpour with 2050 sea levels",
    );
    expect(stormText(null).head).toBe("No rain flooding on the city's maps");
    expect(stormText(null, true).sub).toContain("Hurricane Sandy's storm surge reached this lot in 2012");
    expect(femaText(null, true).sub).toContain("Hurricane Sandy");
    expect(
      safer({ fema: "AE", storm: null }, { fema: null, storm: null }, femaOf),
    ).toBe(1);
    expect(
      safer({ fema: "AE", storm: null }, { fema: "A", storm: null }, femaOf),
    ).toBeNull();
  });
  test("a stormwater scenario that couldn't be read is unknown, not dry", () => {
    expect(stormRank([null, null, null, null])).toBeNull();
    expect(stormText([null, null, null, null]).head).toBe("Not known");
    // Scenarios nest: an unread one is skipped, so a later flood still counts and dry in the worst is dry.
    expect(stormRank([1, null, 2, 2])).toBe(0);
    expect(stormRank([0, null, 2, 2])).toBe(2);
    expect(stormRank([null, 1, 1, 2])).toBe(1);
    expect(stormRank([null, 0, 0, 0])).toBe(4);
    expect(stormText([null, 1, 1, 2]).sub).toContain("may flood in milder rain too");
    expect(stormText([0, 0, 0, null]).head).toBe("Not known");
    expect(safer({ fema: null, storm: [null, null, null, null] }, { fema: null, storm: [0, 1, 1, 2] }, stormOf)).toBeNull();
  });
});

describe("compare: the map's frame", () => {
  const a: [number, number] = [-73.9441, 40.6812], b: [number, number] = [-73.9617, 40.7206];
  test("distances in meters", () => {
    expect(meters(a, a)).toBe(0);
    expect(Math.round(meters(a, b) / 100)).toBe(46);
  });
  test("both places land inside the view, below the verdict card", () => {
    const w = 760, h = 640;
    const f = frameOf([a, b], w, h);
    const k = 2 ** f.zoom;
    for (const p of [a, b]) {
      const x = worldX(p[0], 0) * k - f.x0, y = worldY(p[1], 0) * k - f.y0;
      expect(x).toBeGreaterThan(w * 0.15);
      expect(x).toBeLessThan(w * 0.85);
      expect(y).toBeGreaterThan(h * 0.4);
      expect(y).toBeLessThan(h * 0.9);
    }
    // Three homes far apart (C in Midtown): every pin under the taller card.
    const c: [number, number] = [-73.9857, 40.7484];
    const g = frameOf([a, b, c], w, h, 0.68), kg = 2 ** g.zoom;
    for (const p of [a, b, c]) {
      const x = worldX(p[0], 0) * kg - g.x0, y = worldY(p[1], 0) * kg - g.y0;
      expect(x).toBeGreaterThan(w * 0.15);
      expect(x).toBeLessThan(w * 0.85);
      expect(y).toBeGreaterThan(h * 0.7);
      expect(y).toBeLessThan(h * 0.9);
    }
    // One place: the closest zoom the map allows.
    expect(frameOf([a], w, h).zoom).toBe(15);
  });
});

describe("compare extras", () => {
  const cell = (v: number, m: number): [number, number, number] => [v, m, 120];
  const none = { all: null, recent: null, br0: null, br1: null, br2: null, br3: null };
  test("Worth knowing skips the preset's datasets and their categories", () => {
    const skip = worthSkip(PRESETS.home!);
    for (const g of PRESETS.home!.groups) for (const d of g.measures) if (d.dataset) {
      expect(skip.has(d.cat ? `${d.dataset}.${d.cat}` : d.dataset)).toBe(true);
    }
  });
  test("district rent leads with recent movers, then all renters", () => {
    const d = { year: 2024, puma: "04012", here: { ...none, all: cell(2100, 80), recent: cell(2900, 210) }, city: { ...none, all: cell(1800, 20), recent: cell(2500, 40) } };
    expect(districtOf(d)).toEqual({ v: 2900, m: 210, recent: true, city: 2500, year: 2024, puma: "04012" });
    expect(districtOf({ ...d, here: { ...none, all: cell(2100, 80) } })).toMatchObject({ v: 2100, recent: false, city: 1800 });
    expect(districtOf({ ...d, here: none })).toBeNull();
    expect(districtOf(null)).toBeNull();
  });
  test("an ACS period's last year sets its cap", () => {
    expect(periodYear("2019–2023")).toBe(2023);
    expect(periodYear("2010-2014")).toBe(2014);
    expect(periodYear("")).toBe(9999);
  });
});

describe("compare: schools near a lot", () => {
  const at: [number, number] = [-73.95, 40.68];
  const row = (type: string, lon: number | null, lat: number | null): SchoolRow => [type + " school", type, 2024, lon, lat, {}];
  const schools: Record<string, SchoolRow> = {
    "13K001": row("EMS", -73.951, 40.681), // ~140 m
    "13K002": row("EMS", -73.96, 40.68), // ~840 m
    "13K003": row("HS", -73.9505, 40.6805), // a high school, close
    "13K004": row("EMS", -73.99, 40.70), // ~4 km, too far
    "13K005": row("EMS", null, null), // no location
    "13K006": row("EC", -73.952, 40.68), // early childhood, ~170 m
  };
  test("meters apart within the city", () => {
    expect(metersApart(at, at)).toBe(0);
    expect(Math.abs(metersApart(at, [-73.96, 40.68]) - 843)).toBeLessThan(10);
  });
  test("nearest schools of the zone's level, zoned ones left out, within 2 km", () => {
    expect(nearestSchools(schools, at, "ms", new Set()).map((x) => x.dbn)).toEqual(["13K001", "13K002"]);
    expect(nearestSchools(schools, at, "es", new Set(["13K001"])).map((x) => x.dbn)).toEqual(["13K006", "13K002"]);
    expect(nearestSchools(schools, at, "hs", new Set()).map((x) => x.dbn)).toEqual(["13K003"]);
    expect(nearestSchools(schools, at, "es", new Set(), 1)).toHaveLength(1);
  });
});

describe("compare: worth knowing, with what counts against a home", () => {
  const so = (m: string, score: number, polarity: "worse" | "better" | "neutral", dir: 1 | -1 = 1) => ({
    m, label: m, dir, polarity, year: 2025, n: 10, rate: 5, peer_rate: 1, ratio: 5, rank: 3, of: 100, borough: "Brooklyn", pct: 99, z: 3, z_prev: 2, q: 0.01, score,
  });
  const pick = (s: ReturnType<typeof so>, scope: WorthPick["scope"] = "tract"): WorthPick => ({ s, scope });
  test("negative means more of a bad thing, or less of a good one", () => {
    expect(isNegative({ polarity: "worse", dir: 1 })).toBe(true);
    expect(isNegative({ polarity: "better", dir: -1 })).toBe(true);
    expect(isNegative({ polarity: "worse", dir: -1 })).toBe(false);
    expect(isNegative({ polarity: "neutral", dir: 1 })).toBe(false);
  });
  test("strongest first, the bar and the asked measures left out, one per measure", () => {
    const r = pickWorth([pick(so("trees", 0.9, "better")), pick(so("hpd", 0.95, "worse")), pick(so("low", 0.2, "worse")), pick(so("ems", 0.6, "neutral")), pick(so("ems", 0.7, "neutral"), "building")], new Set(["hpd"]));
    expect(r.map((x) => `${x.scope}:${x.s.m}`)).toEqual(["tract:trees", "building:ems"]);
  });
  test("the strongest negative always shows, even below the top three", () => {
    const r = pickWorth([pick(so("a", 0.9, "better")), pick(so("b", 0.8, "neutral")), pick(so("c", 0.7, "better")), pick(so("rats", 0.5, "worse"), "building")], new Set());
    expect(r.map((x) => x.s.m)).toEqual(["a", "b", "rats"]);
    expect(pickWorth([pick(so("a", 0.9, "better")), pick(so("rats", 0.5, "worse"))], new Set()).map((x) => x.s.m)).toEqual(["a", "rats"]);
  });
  test("a category shown skips only that category; a whole dataset skips all of it", () => {
    expect(pickWorth([pick(so("311x.heat", 0.9, "worse")), pick(so("311x.noise", 0.8, "worse")), pick(so("hpd.C", 0.7, "worse"))], new Set(["311x.noise", "hpd"])).map((x) => x.s.m)).toEqual(["311x.heat"]);
  });
  test("building lanes in the preset are skipped by their base lane", () => {
    const skip = worthSkip(PRESETS.home!);
    for (const g of PRESETS.home!.groups) for (const d of g.measures) if (d.lane) expect(skip.has(d.lane.split(":")[0]!)).toBe(true);
  });
});

import { tournament } from "../src/features/compare/digest";
describe("tournament (three or more homes)", () => {
  test("names the home that reads better than each of the others", () => {
    // C (2) beats A and B; A beats B.
    const t = tournament(3, (i, j) => (j === 2 ? { a: 1, b: 5 } : { a: 4, b: 2 }));
    expect(t.best).toBe(2);
    expect(t.beats).toEqual([[1], [], [0, 1]]);
    expect(t.pairs.find((p) => p.i === 0 && p.j === 2)).toEqual({ i: 0, j: 2, win: 2, of: 6, by: 5 });
  });
  test("no best when the pairs go around in a circle or tie", () => {
    const circle = tournament(3, (i, j) => (i === 0 && j === 1 ? { a: 3, b: 1 } : i === 1 ? { a: 3, b: 1 } : { a: 1, b: 3 }));
    expect(circle.best).toBeNull();
    expect(tournament(3, () => ({ a: 2, b: 2 })).pairs.every((p) => p.win === null)).toBe(true);
  });
});

test("the flood answer's first line leads with Sandy when the surge reached the lot", () => {
  expect(floodLede({ fema: null, storm: [0, 0, 0, 0], sandy: "part" })).toBe(
    "Hurricane Sandy's storm surge reached some of its buildings in 2012. FEMA's zones checked at one point only. No rain flooding at its center on the city's maps.",
  );
  expect(floodLede({ fema: null, storm: [0, 0, 0, 0], sandy: false })).toBe("Outside FEMA's flood zones. No rain flooding on the city's maps.");
});
