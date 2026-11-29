import { describe, expect, test } from "bun:test";
import { DEFAULT_SEARCH, parseSearch, type ViewSearch } from "@bludhaven/schema";
import { freshBase, nextSearch } from "../src/lib/viewState";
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
