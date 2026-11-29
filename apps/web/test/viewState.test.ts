import { describe, expect, test } from "bun:test";
import { DEFAULT_SEARCH, parseSearch, type ViewSearch } from "@bludhaven/schema";
import { changesQuestion, freshBase, nextSearch, withSimple } from "../src/lib/viewState";
import { viewOfQuery } from "../src/lib/queryView";

// A view with every question field set, as after a few questions in a row.
const busy: ViewSearch = {
  ...DEFAULT_SEARCH,
  level: "nta",
  year: 2019,
  from: 2012,
  lens: "amount",
  dollars: "nominal",
  classes: 5,
  rail: true,
  relief: true,
  sel: ["nta:QN0103"],
  layers: ["nypd", "boro"],
  focus: "nta:QN0103+QN0104",
  rank: "top",
  q: "crime in astoria",
  cat: "felony",
  net: "0a1b2c3d4e",
  z: { zoom: 12, lat: 40.76, lon: -73.92 },
  steps: [{ kind: "set", set: "nycha" }],
  query: { op: "rank", entities: [], measures: [{ dataset: "ehdp" }], time: { kind: "latest" }, norm: { kind: "raw" } },
};

describe("a new question replaces the view", () => {
  test("nothing from the last question lingers", () => {
    const v = nextSearch(busy, { q: "harlem vs east harlem", sel: ["nta:MN1001", "nta:MN1101"], level: "nta" }, true);
    expect(v.focus).toBeUndefined();
    expect(v.query).toBeUndefined();
    expect(v.rank).toBeUndefined();
    expect(v.cat).toBeUndefined();
    expect(v.net).toBeUndefined();
    expect(v.year).toBeUndefined();
    expect(v.from).toBeUndefined();
    expect(v.steps).toEqual([]);
    expect(v.layers).toEqual(["rent", "boro"]);
    expect(v.lens).toBe(DEFAULT_SEARCH.lens);
    expect(v.sel).toEqual(["nta:MN1001", "nta:MN1101"]);
  });
  test("display preferences and the camera carry over", () => {
    const v = freshBase(busy);
    expect(v.dollars).toBe("nominal");
    expect(v.classes).toBe(5);
    expect(v.rail).toBe(true);
    expect(v.relief).toBe(true);
    expect(v.z).toEqual(busy.z);
  });
  test("a question asked from a simple answer stays simple (ADR 0029)", () => {
    expect(nextSearch({ ...busy, simple: true }, { q: "rent in astoria" }, true).simple).toBe(true);
    expect(nextSearch({ ...busy, simple: true }, { explore: true, simple: false }).simple).toBe(false);
    expect(freshBase(DEFAULT_SEARCH).simple).toBe(false);
  });
  test("a refinement patches the view", () => {
    const v = nextSearch(busy, { year: 2020 });
    expect(v.focus).toBe(busy.focus);
    expect(v.query).toBe(busy.query);
    expect(v.year).toBe(2020);
  });
  test("the base never shares arrays with the defaults", () => {
    const v = freshBase(busy);
    v.layers.push("nypd");
    v.sel.push("x");
    expect(DEFAULT_SEARCH.layers).toEqual(["rent", "boro"]);
    expect(DEFAULT_SEARCH.sel).toEqual([]);
  });
  test("a fresh view survives the URL round trip", () => {
    const v = nextSearch(busy, { q: "rent in bushwick" }, true);
    expect(
      parseSearch({
        q: "rent in bushwick",
        dollars: "nominal",
        classes: 5,
        rail: 1,
        relief: 1,
        z: "12.00/40.7600/-73.9200",
      }),
    ).toEqual(v);
  });
});

describe("the typed question always says what the screen shows", () => {
  // A Brief card: evictions, highest first, in 2025.
  const brief: ViewSearch = {
    ...DEFAULT_SEARCH,
    layers: ["evictions", "boro"],
    rank: "top",
    year: 2025,
    q: "Evictions rose 14% in 2025. Where are there the most?",
  };
  test("another measure from a chip drops the question", () => {
    const v = nextSearch(brief, { layers: ["voting-poll-sites", "boro"], cat: undefined, steps: [] });
    expect(v.q).toBeUndefined();
    expect(v.layers).toEqual(["voting-poll-sites", "boro"]);
  });
  test("another year, rank, place or kind drops it too", () => {
    for (const p of [
      { year: 2019 },
      { rank: "bottom" as const },
      { focus: "borough:36047" },
      { cat: "felony" },
      { lens: DEFAULT_SEARCH.lens === "change" ? ("amount" as const) : ("change" as const) },
    ])
      expect(nextSearch(brief, p).q, JSON.stringify(p)).toBeUndefined();
  });
  test("opening one place under the question keeps it; moving off the place asked about drops it", () => {
    const open = nextSearch(brief, { sel: ["tract:36047030500"] });
    expect(open.q).toBe(brief.q);
    expect(nextSearch(open, { sel: ["tract:36047030600"] }).q).toBeUndefined();
  });
  test("display changes keep it: borough lines, the level, the camera, the rail", () => {
    for (const p of [
      { layers: ["evictions" as const] },
      { level: "nta" as const },
      { z: { zoom: 13, lat: 40.7, lon: -73.9 } },
      { rail: true },
      { relief: true },
    ])
      expect(nextSearch(brief, p).q, JSON.stringify(p)).toBe(brief.q);
  });
  test("a patch that brings its own question keeps that one", () => {
    expect(nextSearch(brief, { layers: ["nypd", "boro"], q: "crime" }).q).toBe("crime");
  });
  test("changesQuestion ignores identical values", () => {
    expect(changesQuestion(brief, { ...brief, layers: ["evictions", "boro"], steps: [] })).toBe(false);
  });
});

describe("the map shows what a query answers", () => {
  const published = { nypd: {}, rent: {} };
  test("compared places are selected at their level", () => {
    const v = viewOfQuery(
      {
        op: "compare",
        entities: [
          { kind: "nta", id: "MN1001" },
          { kind: "nta", id: "MN1101" },
        ],
        measures: [{ preset: "all" }],
        time: { kind: "latest" },
        norm: { kind: "raw" },
      },
      published,
    );
    expect(v).toEqual({ sel: ["nta:MN1001", "nta:MN1101"], level: "nta" });
  });
  test("a verdict on a place in parts focuses the whole place, not a comparison (QA-92, QA-93)", () => {
    const v = viewOfQuery(
      {
        op: "compare",
        entities: [
          { kind: "nta", id: "BK0401" },
          { kind: "nta", id: "BK0402" },
          { kind: "city", id: "nyc" },
        ],
        measures: [{ dataset: "nypd", cat: "felony" }, { dataset: "shootings" }],
        time: { kind: "latest" },
        norm: { kind: "per", denominator: "residents" },
      },
      published,
    );
    expect(v).toEqual({ focus: "nta:BK0401+BK0402", level: "nta" });
  });
  test("a borough scope focuses it", () => {
    expect(
      viewOfQuery(
        {
          op: "rank",
          entities: [{ kind: "borough", id: "36047" }],
          measures: [{ preset: "home" }],
          time: { kind: "latest" },
          norm: { kind: "raw" },
        },
        published,
      ).focus,
    ).toBe("borough:36047");
  });
  test("one published dataset colors the map", () => {
    const v = viewOfQuery(
      {
        op: "trend",
        entities: [{ kind: "zip", id: "11216" }],
        measures: [{ dataset: "nypd", cat: "felony" }],
        time: { kind: "series" },
        norm: { kind: "raw" },
      },
      published,
    );
    expect(v.layers).toEqual(["nypd", "boro"]);
    expect(v.sel).toEqual(["zip:11216"]);
  });
  test("a measure's category goes to the map with its dataset", () => {
    expect(
      viewOfQuery(
        {
          op: "rank",
          entities: [],
          measures: [{ dataset: "nypd.felony" }],
          time: { kind: "latest" },
          norm: { kind: "raw" },
        },
        published,
      ).cat,
    ).toBe("felony");
  });
  test("a dataset that isn't published leaves rent on the map", () => {
    const v = viewOfQuery(
      {
        op: "rank",
        entities: [],
        measures: [{ dataset: "ehdp.2434-1381" }],
        time: { kind: "latest" },
        norm: { kind: "raw" },
      },
      published,
    );
    expect(v.layers).toBeUndefined();
  });
  test("a building is not an area: the map is left alone", () => {
    expect(
      viewOfQuery(
        {
          op: "records",
          entities: [{ kind: "lot", id: "3017890001" }],
          measures: [{ dataset: "hpd" }],
          time: { kind: "latest" },
          norm: { kind: "raw" },
        },
        {},
      ),
    ).toEqual({});
  });
});

describe("withSimple", () => {
  test("keeps workspace answers and a building's sunlight simple; other pages open as they are", () => {
    expect(withSimple("/?q=x")).toBe("/?q=x&simple=1");
    expect(withSimple("/b/1009720001?a=1+Stuyvesant+Oval#sunlight")).toBe("/b/1009720001?a=1+Stuyvesant+Oval&simple=1#sunlight");
    expect(withSimple("/b/1009720001#sunlight")).toBe("/b/1009720001?simple=1#sunlight");
    expect(withSimple("/b/1009720001")).toBe("/b/1009720001");
    expect(withSimple("/biz/123")).toBe("/biz/123");
  });
});
