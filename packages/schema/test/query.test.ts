import { describe, expect, test } from "bun:test";
import { DEFAULT_SEARCH, parseQuery, parseSearch, queryOf, resolveGrain, serializeQuery, type Query } from "../src";

describe("C11 view grammar", () => {
  test("a query round-trips through the URL", () => {
    const q: Query = {
      op: "compare",
      entities: [
        { kind: "lot", id: "1008350041" },
        { kind: "lot", id: "3012340005" },
      ],
      measures: [{ preset: "home" }],
      time: { kind: "latest" },
      norm: { kind: "typical" },
    };
    const raw = serializeQuery(q);
    expect(raw).toEqual({ op: "compare", e: "lot:1008350041,lot:3012340005", m: "@home", norm: "typical" });
    expect(parseQuery(raw)).toEqual(q);
    const t = parseQuery({ op: "trend", e: "nta:BK0302,city", m: "311x.noise", t: "2019.." });
    expect(t?.entities).toEqual([
      { kind: "nta", id: "BK0302" },
      { kind: "city", id: "nyc" },
    ]);
    expect(t?.time).toEqual({ kind: "span", from: 2019 });
    expect(parseQuery({ op: "records", e: "rec:restaurants:50012345", m: "restaurants" })?.entities[0]).toEqual({
      kind: "rec",
      dataset: "restaurants",
      id: "50012345",
    });
  });
  test("bad values fall away; too few entities or measures is no query", () => {
    expect(parseQuery({ op: "compare", e: "lot:1", m: "rent" })).toBeUndefined();
    expect(parseQuery({ op: "relate", m: "rent" })).toBeUndefined();
    // A relate holds two to four measures (ADR 0028); a fifth falls away.
    const r = parseQuery({
      op: "relate",
      e: "nta:BK0301",
      m: "bedbugs.infested_units,rodents.failed-for-rat-activity,hpd,311x.noise,evictions",
    })!;
    expect(r.measures.map((m) => ("dataset" in m ? m.dataset : m.preset))).toEqual([
      "bedbugs",
      "rodents",
      "hpd",
      "311x",
    ]);
    expect(parseQuery({ op: "nope", m: "rent" })).toBeUndefined();
    const q = parseQuery({
      op: "profile",
      e: "lot:1,tract:2",
      m: "rent,BAD!,evictions.x.y,hpd",
      t: "2030..2020",
      norm: "per.parsecs",
    })!;
    expect(q.entities).toHaveLength(1);
    expect(q.measures).toEqual([{ dataset: "rent" }, { dataset: "hpd" }]);
    expect(q.time).toEqual({ kind: "latest" });
    expect(q.norm).toEqual({ kind: "raw" });
  });
  test("a measure is read at the finest grain at or above the entity, never a sibling", () => {
    expect(resolveGrain("lot", ["tract", "nta", "zip"])).toEqual({ grain: "tract", via: true });
    expect(resolveGrain("lot", ["lot", "tract"])).toEqual({ grain: "lot", via: false });
    expect(resolveGrain("nta", ["tract", "zip", "borough"])).toEqual({ grain: "borough", via: true });
    expect(resolveGrain("zip", ["zip"])).toEqual({ grain: "zip", via: false });
    expect(resolveGrain("tract", ["lot"])).toBeUndefined();
  });
  test("older links map onto the grammar", () => {
    const s = (raw: Record<string, string>) => queryOf(parseSearch(raw));
    expect(queryOf(DEFAULT_SEARCH)).toMatchObject({ op: "map", measures: [{ dataset: "rent" }] });
    expect(s({ layers: "rent,boro", sel: "nta:QN0103,nta:QN0201" })).toMatchObject({
      op: "compare",
      entities: [
        { kind: "nta", id: "QN0103" },
        { kind: "nta", id: "QN0201" },
      ],
    });
    expect(s({ layers: "evictions,boro", focus: "borough:36047", rank: "top" })).toMatchObject({
      op: "rank",
      entities: [{ kind: "borough", id: "36047" }],
      measures: [{ dataset: "evictions" }],
    });
    expect(s({ layers: "evictions,boro", steps: "w.311x.vs.noise" })).toMatchObject({
      op: "relate",
      measures: [{ dataset: "evictions" }, { dataset: "311x", cat: "noise" }],
    });
    expect(s({ layers: "evictions,boro", focus: "borough:36047", from: "2018" })).toMatchObject({
      op: "trend",
      time: { kind: "span", from: 2018 },
    });
    expect(s({ layers: "311x,boro", cat: "noise", sel: "tract:36047042500" })).toMatchObject({
      op: "profile",
      measures: [{ dataset: "311x", cat: "noise" }],
    });
  });
});

describe("C4 carries a measure's meaning", () => {
  test("a manifest with and without measure metadata decodes", async () => {
    const { decodeDataset } = await import("../src");
    const base = {
      schema_version: 1,
      dataset: "x",
      version: "v",
      refreshed_at: "t",
      source_updated_at: {},
      watermark: null,
      inputs: {},
      years: {},
      breaks: {},
      cubes: {},
      changes: { kind: "publish", summary: "" },
    };
    expect(() => decodeDataset(base)).not.toThrow();
    const m = {
      unit: "count",
      agg: "sum",
      grains: ["lot", "tract", "nta"],
      polarity: "worse",
      denominator: "homes",
      uncertainty: "poisson",
      records: { kind: "lanes", key: "hpd" },
    };
    expect(decodeDataset({ ...base, measure: m }).measure?.polarity).toBe("worse");
    expect(() => decodeDataset({ ...base, measure: { ...m, polarity: "bad" } })).toThrow();
  });
});

describe("C7 carries the query", () => {
  test("op, e, m, t and norm ride in the search and come back", async () => {
    const { serializeSearch } = await import("../src");
    const s = parseSearch({ op: "profile", e: "tract:36047042500", m: "@all", layers: "rent,boro" });
    expect(s.query).toMatchObject({
      op: "profile",
      entities: [{ kind: "tract", id: "36047042500" }],
      measures: [{ preset: "all" }],
    });
    expect(serializeSearch(s)).toMatchObject({ op: "profile", e: "tract:36047042500", m: "@all" });
    expect(parseSearch(serializeSearch(s)).query).toEqual(s.query!);
    expect(parseSearch({ layers: "rent,boro" }).query).toBeUndefined();
    expect(parseSearch({ op: "nope", m: "@all" }).query).toBeUndefined();
  });
});

describe("rank over several measures", () => {
  test("keeps up to four measures", () => {
    const q = parseQuery({ op: "rank", m: "nypd.felony,shootings,collisions,arrests,311x", norm: "per.residents" });
    expect(q?.measures.map((m) => ("dataset" in m ? m.dataset : m.preset))).toEqual([
      "nypd",
      "shootings",
      "collisions",
      "arrests",
    ]);
  });
});

test("a compare keeps four places and the city a verdict reads them against", () => {
  const q = parseQuery({
    op: "compare",
    e: "nta:QN0101,nta:QN0102,nta:QN0103,nta:QN0104,city",
    m: "rodents.failed-for-rat-activity",
  });
  expect(q?.entities.map((e) => e.id)).toEqual(["QN0101", "QN0102", "QN0103", "QN0104", "nyc"]);
});
