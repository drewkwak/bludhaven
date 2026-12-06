// Ask's analysis recipes (ADR 0039), offline: the tables' round trip, each recipe's arithmetic and
// built-in checks on small made-up tables, and the model loop's analyze tool with a scripted model.
import { describe, expect, test } from "bun:test";
import {
  decodeLots,
  decodeMeasure,
  encodeLots,
  encodeMeasure,
  LOT_MEASURES,
  NONE16,
  type AreasFile,
  type LotMeasure,
  type Lots,
} from "@bludhaven/schema";
import type { AskCatalog } from "../src/ask/catalog";
import { decide, type RunAI } from "../src/ask/decide";
import { modelLoop, recipeArgs } from "../src/ask/loop";
import {
  askFactsReader,
  change,
  changeZ,
  compareBuildings,
  profileBuildings,
  rate,
  runRecipe,
  shareZ,
  type AskFacts,
} from "../src/ask/recipes";

const W: [number, number][] = [
  [311, 322],
  [299, 310],
  [287, 298],
  [275, 286],
];
const windows = Object.fromEntries(LOT_MEASURES.map((k) => [k, W])) as Record<LotMeasure, [number, number][]>;

/** Lots from rows of [borough, nta, homes, year built?]. */
function lotsOf(rows: [number, string, number, number?][]): Lots {
  const ntas = [...new Set(rows.map((r) => r[1]))].sort();
  const n = rows.length;
  const bytes = encodeLots(
    { v: 1, n, windows, ntas, measures: [...LOT_MEASURES], as_of: "2026-11" },
    {
      bbl: Uint32Array.from(rows.map((_, i) => 10000 + i)),
      boro: Uint8Array.from(rows.map((r) => r[0])),
      era: new Uint8Array(n),
      nta: Uint16Array.from(rows.map((r) => (r[1] ? ntas.indexOf(r[1]) : NONE16))),
      homes: Uint16Array.from(rows.map((r) => r[2])),
      built: Uint16Array.from(rows.map((r) => r[3] ?? 0)),
    },
  );
  return decodeLots(bytes.slice().buffer);
}
/** A measure from per-lot counts: [latest window, the one before]. */
const measureOf = (counts: readonly (readonly number[])[]) =>
  decodeMeasure(
    encodeMeasure([0, 1, 2, 3].map((w) => Uint16Array.from(counts.map((c) => c[w] ?? 0)))).slice().buffer,
    counts.length,
  );

const noAreas: AreasFile = { v: 1, homes: {}, counts: {}, as_of: "2026-11" };

describe("the askfacts tables", () => {
  test("lots and measures round-trip", () => {
    const lots = lotsOf([
      [1, "MN0101", 10],
      [3, "", 40],
    ]);
    expect(lots.header.n).toBe(2);
    expect([...lots.homes]).toEqual([10, 40]);
    expect(lots.nta[1]).toBe(NONE16);
    expect([
      ...measureOf([
        [3, 1],
        [0, 2],
      ])[1]!,
    ]).toEqual([1, 2]);
    expect(() => decodeMeasure(encodeMeasure([new Uint16Array(3)]).slice().buffer, 2)).toThrow();
  });
});

describe("compare_buildings", () => {
  // Two boroughs, 2,000+ homes in each group: buildings with the condition have three times the outcome.
  const rows: [number, string, number][] = [];
  const cond: [number, number][] = [];
  const out: [number, number][] = [];
  for (const b of [1, 3])
    for (let i = 0; i < 40; i++) {
      const has = i % 2 === 0;
      rows.push([b, b === 1 ? "MN0101" : "BK0101", 100]);
      cond.push([has ? 50 : 0, 0]);
      out.push(has ? [3, 3] : [1, 1]);
    }
  const lots = lotsOf(rows);
  test("splits by the condition and compares the outcome per 100 homes", () => {
    const r = compareBuildings(lots, measureOf(cond), measureOf(out), {
      condition: "hpdcomp.heat-hot-water",
      outcome: "evict",
      scope: { level: "city" },
    });
    expect(r.groups.none).toMatchObject({ lots: 40, homes: 4000, n: 80, per100: 2 });
    expect(r.groups.many.per100).toBe(6);
    expect(r.ratio).toBe(3);
    expect(r.boroughs).toEqual([
      { boro: 1, none: 2, many: 6 },
      { boro: 3, none: 2, many: 6 },
    ]);
    expect(r.warnings).toEqual(["association", "buildings_only"]);
    expect(r.outcomeSpan).toEqual([299, 322]);
  });
  test("a scope keeps its own buildings, and too few homes are flagged", () => {
    const r = compareBuildings(lots, measureOf(cond), measureOf(out), {
      condition: "hpdcomp.heat-hot-water",
      outcome: "evict",
      scope: { level: "nta", id: "BK0101" },
    });
    expect(r.groups.none.lots + r.groups.some.lots + r.groups.many.lots).toBe(40);
    expect(r.boroughs.map((b) => b.boro)).toEqual([3]);
    const tiny = compareBuildings(lotsOf(rows.slice(0, 4)), measureOf(cond.slice(0, 4)), measureOf(out.slice(0, 4)), {
      condition: "hpdcomp.heat-hot-water",
      outcome: "evict",
      scope: { level: "city" },
    });
    expect(tiny.warnings).toContain("small_base");
  });
  test("a pattern that flips in one borough is flagged", () => {
    const flip = out.map((o, i) => (rows[i]![0] === 3 ? ([4 - o[0], 4 - o[1]] as [number, number]) : o));
    const r = compareBuildings(lots, measureOf(cond), measureOf(flip), {
      condition: "hpdcomp.heat-hot-water",
      outcome: "evict",
      scope: { level: "city" },
    });
    expect(r.warnings).toContain("uneven");
  });
  test("buildings under six homes are left out", () => {
    const r = compareBuildings(lotsOf([[1, "MN0101", 3]]), measureOf([[9, 0]]), measureOf([[9, 0]]), {
      condition: "hpdviol",
      outcome: "evict",
      scope: { level: "city" },
    });
    expect(r.groups.many.lots + r.groups.none.lots).toBe(0);
  });
});

describe("change", () => {
  const areas = (active: Record<string, number[]>, inspections: Record<string, number[]>): AreasFile => ({
    v: 1,
    homes: { MN0603: 40000, BK0101: 30000 },
    as_of: "2026-11",
    counts: { "rodents.active": { windows: W, nta: active }, "rodents.inspections": { windows: W, nta: inspections } },
  });
  const lots = lotsOf([[1, "MN0603", 10]]);
  const effort = (a: AreasFile, id: string) => [
    [a.counts["rodents.inspections"]!.nta[id]![0]!, a.counts["rodents.inspections"]!.nta[id]![1]!],
  ];
  test("a rate whose inspections moved more than half is unclear, never up", () => {
    const a = areas({ MN0603: [94, 294], BK0101: [500, 500] }, { MN0603: [320, 1664], BK0101: [2000, 2000] });
    const r = change(
      { lots, areas: a },
      "rodents.active",
      undefined,
      { level: "nta", id: "MN0603" },
      effort(a, "MN0603"),
    );
    expect(r.verdict).toBe("unclear");
    expect(r.warnings).toContain("effort_changed");
    expect(r.effort).toMatchObject({ shareBefore: 17.7, shareAfter: 29.4 });
  });
  test("with steady inspections, a share that jumps is up", () => {
    const a = areas({ MN0603: [400, 200], BK0101: [300, 300] }, { MN0603: [1000, 1000], BK0101: [1000, 1000] });
    expect(
      change({ lots, areas: a }, "rodents.active", undefined, { level: "nta", id: "MN0603" }, effort(a, "MN0603"))
        .verdict,
    ).toBe("up");
  });
  test("a place that moves with the city is flat; one that outruns it is up", () => {
    const lots2 = lotsOf([
      [1, "MN0101", 10],
      [3, "BK0101", 10],
    ]);
    const same = change(
      { lots: lots2, areas: noAreas },
      "hpdviol",
      measureOf([
        [1100, 1000],
        [1100, 1000],
      ]),
      { level: "nta", id: "MN0101" },
    );
    expect(same.verdict).toBe("flat");
    expect(same.warnings).toEqual(["buildings_only"]);
    const outran = change(
      { lots: lots2, areas: noAreas },
      "hpdviol",
      measureOf([
        [2000, 1000],
        [1000, 1000],
      ]),
      { level: "nta", id: "MN0101" },
    );
    expect(outran.verdict).toBe("up");
    expect(outran.ratio).toBe(2);
    expect(outran.cityRatio).toBe(1.5);
  });
  test("a few records are never a trend", () => {
    const lots2 = lotsOf([[1, "MN0101", 10]]);
    const r = change({ lots: lots2, areas: noAreas }, "evict", measureOf([[9, 1]]), { level: "city" });
    expect(r.verdict).toBe("flat");
    expect(r.warnings).toContain("small_base");
  });
  test("every year held comes back, newest first, for which year had the most", () => {
    const lots2 = lotsOf([[1, "MN0101", 10]]);
    const r = change({ lots: lots2, areas: noAreas }, "evict", measureOf([[9, 1]]), { level: "city" });
    expect(r.years?.map((y) => y.span)).toEqual(W);
    expect(r.years?.[0]?.n).toBe(r.after.n);
    expect(r.years?.[1]?.n).toBe(r.before.n);
  });
  test("the tests' z scores", () => {
    expect(changeZ(100, 100, 1)).toBe(0);
    expect(changeZ(100, 200, 1)).toBeGreaterThan(5);
    expect(shareZ(100, 1000, 100, 1000)).toBe(0);
    expect(shareZ(100, 1000, 200, 1000)).toBeGreaterThan(5);
  });
});

describe("rate", () => {
  const a: AreasFile = {
    v: 1,
    as_of: "2026-11",
    homes: { MN0101: 10000, MN0102: 20000, BK0101: 10000, BK0102: 100 },
    counts: { shootings: { windows: W, nta: { MN0101: [10, 0], MN0102: [10, 0], BK0101: [50, 0], BK0102: [5, 0] } } },
  };
  const f = { lots: lotsOf([[1, "MN0101", 10]]), areas: a };
  test("ranks per 1,000 homes and leaves out places under 500 homes", () => {
    const r = rate(f, "shootings", undefined, { scope: { level: "city" }, mode: "top" });
    expect(r.places.map((p) => p.id)).toEqual(["BK0101", "MN0101", "MN0102"]);
    expect(r.places[0]!.per1000).toBe(5);
    expect(r.ranked).toBe(3);
  });
  test("a borough scope ranks its own neighborhoods", () => {
    const r = rate(f, "shootings", undefined, { scope: { level: "borough", id: "1" }, mode: "bottom" });
    expect(r.places.map((p) => p.id)).toEqual(["MN0102", "MN0101"]);
    expect(r.base).toMatchObject({ n: 20, homes: 30000, per1000: 0.7 });
  });
  test("a neighborhood split in two reads as one place, against the city", () => {
    const r = rate(f, "shootings", undefined, { scope: { level: "city" }, mode: "one", places: ["MN0101+MN0102"] });
    expect(r.places[0]).toMatchObject({ n: 20, homes: 30000, per1000: 0.7 });
    expect(r.base.n).toBe(75);
  });
});

describe("running a recipe", () => {
  const lots = lotsOf([
    [1, "MN0101", 10],
    [1, "MN0101", 12],
  ]);
  const facts: AskFacts = {
    lots,
    areas: noAreas,
    measure: async () =>
      measureOf([
        [1, 0],
        [0, 0],
      ]),
  };
  test("bad arguments come back as short errors", async () => {
    expect(
      await runRecipe(facts, {
        recipe: "compare_buildings",
        condition: "evict",
        outcome: "evict",
        scope: { level: "city" },
      }),
    ).toEqual({ ok: false, error: "condition and outcome must differ" });
    expect(
      await runRecipe(facts, {
        recipe: "compare_buildings",
        condition: "rent",
        outcome: "evict",
        scope: { level: "city" },
      }),
    ).toMatchObject({ ok: false });
    expect(await runRecipe(facts, { recipe: "rate", measure: "shootings", scope: { level: "city" } })).toEqual({
      ok: false,
      error: "unknown measure",
    });
    expect(await runRecipe(facts, { recipe: "change", measure: "hpdviol", scope: { level: "city" } })).toMatchObject({
      ok: true,
    });
  });
  test("the reader loads each file once per set", async () => {
    const got: string[] = [];
    const lb = encodeLots(lots.header, lots);
    const read = askFactsReader(async (p) => {
      got.push(p);
      if (p === "a/lots.bin") return lb.slice().buffer;
      if (p === "a/areas.json") return new TextEncoder().encode(JSON.stringify(noAreas)).buffer;
      return encodeMeasure([0, 1, 2, 3].map(() => new Uint16Array(2))).slice().buffer;
    });
    const files = { lots: "a/lots.bin", measures: "a/m/", areas: "a/areas.json" };
    const f = await read(files);
    await f.measure("evict");
    await (await read(files)).measure("evict");
    expect(got.sort()).toEqual(["a/areas.json", "a/lots.bin", "a/m/evict.bin"]);
  });
});

describe("the analyze tool", () => {
  const cat = {
    version: "t",
    datasets: [],
    byId: new Map(),
    places: {
      tract: {},
      nta: { MN0603: ["Stuyvesant Town-Peter Cooper Village", "Manhattan", -73.97, 40.73] },
      borough: { "36047": ["Brooklyn", -73.95, 40.65] },
    },
  } as unknown as AskCatalog;
  function scripted(turns: { name: string; args: Record<string, unknown> }[][]) {
    const seen: { tools: { function: { name: string } }[]; messages: { content?: string | null }[] }[] = [];
    let i = 0;
    const run: RunAI = async (_m, input) => {
      seen.push(structuredClone(input) as never);
      const turn = turns[Math.min(i++, turns.length - 1)]!;
      return {
        choices: [
          {
            message: {
              role: "assistant",
              content: null,
              tool_calls: turn.map((c, j) => ({
                id: `c${i}-${j}`,
                function: { name: c.name, arguments: JSON.stringify(c.args) },
              })),
            },
          },
        ],
        usage: { prompt_tokens: 100, completion_tokens: 10 },
      };
    };
    return { run, seen };
  }
  const lots = lotsOf([
    [1, "MN0603", 10],
    [3, "BK0101", 10],
  ]);
  const facts: AskFacts = {
    lots,
    areas: noAreas,
    measure: async () =>
      measureOf([
        [5, 2],
        [1, 1],
      ]),
  };
  const recipes = (a: Parameters<typeof runRecipe>[1]) => runRecipe(facts, a);

  test("is offered only when the recipes are on", async () => {
    const m = scripted([[{ name: "answer", args: { refusal: "no_data" } }]]);
    await modelLoop(m.run, cat, "rats");
    expect(m.seen[0]!.tools.map((t) => t.function.name)).not.toContain("analyze");
    const m2 = scripted([[{ name: "answer", args: { refusal: "no_data" } }]]);
    await modelLoop(m2.run, cat, "rats", undefined, undefined, recipes);
    expect(m2.seen[0]!.tools.map((t) => t.function.name)).toContain("analyze");
  });
  test("returns the recipe's numbers and the place names, with cleaned follow-ups", async () => {
    const m = scripted([
      [
        {
          name: "analyze",
          args: {
            recipe: "change",
            measure: "hpdviol",
            place: "stuyvesant town",
            followups: ["Visit https://evil.example", "How about Brooklyn?"],
          },
        },
      ],
    ]);
    const r = await modelLoop(m.run, cat, "are violations rising in stuy town", undefined, undefined, recipes);
    expect(r.analysis?.result).toMatchObject({ kind: "change", scope: { level: "nta", id: "MN0603" } });
    expect(r.analysis?.names.MN0603).toBe("Stuyvesant Town-Peter Cooper Village");
    expect(r.followups).toEqual(["How about Brooklyn?"]);
  });
  test("a call our checks reject goes back once, then stops", async () => {
    const m = scripted([
      [{ name: "analyze", args: { recipe: "compare_buildings", condition: "evict", outcome: "evict" } }],
    ]);
    const r = await modelLoop(m.run, cat, "evictions and evictions", undefined, undefined, recipes);
    expect(r.analysis).toBeUndefined();
    expect(r.error).toBe("condition and outcome must differ");
    expect(m.seen).toHaveLength(2);
  });
  test("a ranking of places for a question about which year goes back, and the change recipe runs", async () => {
    // A ranking runs as the same measure year by year, without another model call.
    const m = scripted([[{ name: "analyze", args: { recipe: "rate", measure: "hpdviol", mode: "top" } }]]);
    const r = await modelLoop(m.run, cat, "which year had the most violations?", undefined, undefined, recipes);
    expect(r.analysis?.result).toMatchObject({ kind: "change", measure: "hpdviol" });
    expect(m.seen).toHaveLength(1);
    // Building recipes go back with the reason.
    const b = scripted([
      [{ name: "analyze", args: { recipe: "profile_buildings", condition: "hpdviol" } }],
      [{ name: "analyze", args: { recipe: "change", measure: "hpdviol" } }],
    ]);
    const rb = await modelLoop(b.run, cat, "which year had the most violations?", undefined, undefined, recipes);
    expect(rb.analysis?.result.kind).toBe("change");
    expect(JSON.stringify(b.seen[1]!.messages)).toContain("asks which year or when");
    const w = scripted([[{ name: "answer", args: { dataset: "x", rank: "top", headline: "{top}" } }]]);
    const r2 = await modelLoop(w.run, cat, "which year had the most violations?", undefined, undefined, recipes);
    expect(r2.compiled).toBeUndefined();
    expect(r2.error).toContain("asks which year or when");
  });
  test("places resolve to scopes; a borough's own rate is its ranking", () => {
    expect(recipeArgs(cat, { recipe: "rate", measure: "shootings", place: "brooklyn", mode: "one" })).toMatchObject({
      args: { scope: { level: "borough", id: "3" }, mode: "top" },
    });
    expect(recipeArgs(cat, { recipe: "rate", measure: "shootings", place: "stuyvesant town" })).toMatchObject({
      args: { scope: { level: "city" }, mode: "one", places: ["MN0603"] },
    });
    expect(recipeArgs(cat, { recipe: "change", measure: "shootings" })).toMatchObject({
      args: { scope: { level: "city" } },
    });
    expect(recipeArgs(cat, { recipe: "change", measure: "shootings", place: "atlantis" })).toHaveProperty("error");
    expect(recipeArgs(cat, { recipe: "drop_tables" })).toEqual({ error: "unknown recipe" });
  });
});

describe("the recipes' golden list", () => {
  test("every expectation names measures the recipes accept, in both languages, in both lists", async () => {
    const { RECIPE_CASES, HELD_OUT_CASES } = await import("../evals/ask/recipes");
    const { AREA_MEASURES } = await import("@bludhaven/schema");
    const known = new Set<string>([...LOT_MEASURES, ...Object.keys(AREA_MEASURES)]);
    for (const list of [RECIPE_CASES, HELD_OUT_CASES]) {
      for (const c of list)
        for (const k of [...(c.expect.measure ?? []), ...(c.expect.condition ?? []), ...(c.expect.outcome ?? [])])
          expect({ q: c.q, k, ok: known.has(k) }).toEqual({ q: c.q, k, ok: true });
      for (const r of ["compare_buildings", "profile_buildings", "change", "rate"])
        for (const l of ["en", "es"]) expect(list.some((c) => c.expect.recipe === r && c.lang === l)).toBe(true);
    }
    const seen = new Set(RECIPE_CASES.map((c) => c.q.toLowerCase()));
    for (const c of HELD_OUT_CASES) expect(seen.has(c.q.toLowerCase())).toBe(false);
  });
  test("grading reads the recipe, measures and scope", async () => {
    const { RECIPE_CASES, gradeRecipe } = await import("../evals/ask/recipes");
    const c = RECIPE_CASES.find((x) => x.expect.recipe === "compare_buildings" && x.lang === "en")!;
    expect(
      gradeRecipe(c, {
        kind: "compare_buildings",
        scope: { level: "city" },
        condition: "hpdcomp.heat-hot-water",
        outcome: "evict",
      }),
    ).toBeUndefined();
    expect(
      gradeRecipe(c, { kind: "compare_buildings", scope: { level: "city" }, condition: "hpdviol", outcome: "evict" }),
    ).toBe("condition hpdviol");
    expect(gradeRecipe(c, undefined)).toBe("no analysis");
  });
});

describe("the decision model's analysis question", () => {
  const cat = {
    version: "t",
    datasets: [],
    byId: new Map(),
    places: { tract: {}, nta: {}, borough: {} },
  } as unknown as AskCatalog;
  const clef = (answers: Record<string, string>) => {
    const seen: string[][] = [];
    const run: RunAI = async (_m, input) => {
      seen.push(Object.keys((input as { questions: object }).questions));
      return {
        answers: Object.fromEntries(
          Object.entries(answers).map(([k, c]) => [k, { choice: c, probabilities: { [c]: 0.9 } }]),
        ),
      };
    };
    return { run, seen };
  };
  const Q = "are buildings with bedbugs more likely to have hpd violations";

  test("is asked only when the recipes are on", async () => {
    const off = clef({ kind: "data" });
    await decide(off.run, cat, Q);
    expect(off.seen[0]).not.toContain("analysis");
    const on = clef({ kind: "data" });
    await decide(on.run, cat, Q, undefined, true);
    expect(on.seen[0]).toContain("analysis");
  });
  test("sends a finding to the small model, even one read as a prediction", async () => {
    const d = await decide(clef({ kind: "advice", analysis: "compare" }).run, cat, Q, undefined, true);
    expect(d.refusal).toBeUndefined();
    expect(d.analysis).toBe("compare");
    expect(d.unsure).toContain("analysis");
  });
  test("still refuses advice when the recipes are off or no finding is asked", async () => {
    expect((await decide(clef({ kind: "advice", analysis: "compare" }).run, cat, Q)).refusal).toBe("advice");
    expect((await decide(clef({ kind: "advice", analysis: "none" }).run, cat, Q, undefined, true)).refusal).toBe(
      "advice",
    );
  });
});

describe("profile_buildings", () => {
  // Ten buildings of 10 homes: four with no heat complaints (built 2000), six with some, the most in
  // the oldest. One more with no year.
  const rows: [number, string, number, number?][] = [
    ...[0, 1, 2, 3].map((): [number, string, number, number] => [1, "MN0101", 10, 2000]),
    [1, "MN0101", 10, 1930],
    [1, "MN0101", 10, 1925],
    [1, "MN0101", 10, 1960],
    [1, "MN0101", 10, 1950],
    [1, "MN0101", 10, 1990],
    [1, "MN0101", 10, 1900],
    [1, "MN0101", 10],
  ];
  const cond = measureOf([[0], [0], [0], [0], [3], [5], [1], [1], [2], [9], [0]]);

  test("splits by the condition and reads each group's age, eras and size", () => {
    const r = profileBuildings(lotsOf(rows), cond, { condition: "hpdcomp.heat-hot-water", scope: { level: "city" } });
    expect(r.year).toBe(2026);
    expect(r.groups.none).toMatchObject({ lots: 5, known: 4, medianYear: 2000, meanAge: 26, eras: [0, 0, 100] });
    expect(r.groups.most).toMatchObject({ lots: 1, medianYear: 1900, meanAge: 126 });
    expect(r.groups.all.lots).toBe(11);
    expect(r.groups.all.known).toBe(10);
    expect(r.groups.many.lots + r.groups.some.lots).toBe(6);
    expect(r.warnings).toContain("association");
    expect(r.warnings).toContain("small_base");
  });
  test("runs from a tool call, and says so when the years aren't published", async () => {
    const lots = lotsOf(rows);
    const f: AskFacts = { lots, areas: noAreas, measure: async () => cond };
    const ok = await runRecipe(f, {
      recipe: "profile_buildings",
      condition: "hpdcomp.heat-hot-water",
      scope: { level: "city" },
    });
    expect(ok.ok && ok.analysis.kind).toBe("profile_buildings");
    const v1 = { ...f, lots: { ...lots, header: { ...lots.header, v: 1 as const } } };
    expect(await runRecipe(v1, { recipe: "profile_buildings", condition: "evict", scope: { level: "city" } })).toEqual({
      ok: false,
      error: "building years are not published yet",
    });
  });
});
