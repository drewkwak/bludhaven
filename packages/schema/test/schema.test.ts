import { describe, expect, test } from "bun:test";
import { DEFAULT_SEARCH, decodeCube, encodeCube, parseSearch, restoreSearch, serializeSearch, pct, usd, span, moeUsd, count } from "../src";

describe("cube", () => {
  test("round-trips a series", () => {
    const n = 5;
    const mk = (year: number) => ({
      year,
      value: Uint16Array.from({ length: n }, (_, i) => 1000 + i + year),
      moe: Uint16Array.from({ length: n }, (_, i) => 50 + i),
      flags: Uint8Array.from({ length: n }, (_, i) => i % 3),
    });
    const c = { kind: "series" as const, basis: "real-all" as const, dollarYear: 2025, nAreas: n, years: [mk(2010), mk(2024)] };
    const back = decodeCube(encodeCube(c));
    expect(back.years.map((y) => y.year)).toEqual([2010, 2024]);
    expect([...back.years[1]!.value]).toEqual([...c.years[1]!.value]);
    expect([...back.years[0]!.flags]).toEqual([0, 1, 2, 0, 1]);
    expect(back.dollarYear).toBe(2025);
  });
  test("rejects garbage", () => {
    expect(() => decodeCube(new Uint8Array(16))).toThrow();
  });
});

describe("url state", () => {
  test("defaults never throw", () => {
    expect(parseSearch({})).toEqual(DEFAULT_SEARCH);
    expect(parseSearch({ lens: "nope", year: "abc", classes: 99, sel: "x:1", z: "a/b" })).toEqual(DEFAULT_SEARCH);
    expect(parseSearch({ layers: "rent,Bad Id!,nypd" }).layers).toEqual(["rent", "nypd"]);
  });
  test("restoring a saved view clears question keys it lacks", () => {
    const now = { ...parseSearch({ focus: "nta:QN0201", year: "2019", q: "old" }) };
    const next = { ...now, ...restoreSearch({ level: "nta", sel: "nta:QN0101,nta:QN0201" }) };
    expect(next.focus).toBeUndefined();
    expect(next.year).toBeUndefined();
    expect(next.sel).toEqual(["nta:QN0101", "nta:QN0201"]);
  });
  test("tier 2 layer ids: hyphenated slugs up to 32 characters", () => {
    expect(parseSearch({ layers: "dob-safety-violations,-bad,bad-,a".concat(",", "x".repeat(33)) }).layers).toEqual(["dob-safety-violations", "a"]);
  });
  test("every control round-trips", () => {
    const s = parseSearch({
      level: "nta", year: "2022", from: "2012", dollars: "nominal", cpi: "rent", lens: "amount",
      classes: "5", view: "table", sel: "tract:36047042500,nta:BK0101", layers: "rent,hpd",
      relief: "1", rail: "1", explore: "1", simple: "1", z: "12.50/40.7000/-73.9500", pitch: "42", bearing: "-20", focus: "nta:BK0302", rank: "top", cat: "felony", steps: "s.nycha~m.rent.around.0", q: "rent in bushwick",
    });
    expect(parseSearch(serializeSearch(s))).toEqual(s);
  });
  test("steps must reference an earlier set", () => {
    expect(parseSearch({ steps: "m.rent.around.0" }).steps).toEqual([]);
    expect(parseSearch({ steps: "s.nycha~m.rent.around.0~m.rent.inside.1" }).steps).toHaveLength(2);
  });
  test("where steps join a second dataset", () => {
    const s = parseSearch({ layers: "evictions,boro", steps: "w.rent.top.change" });
    expect(s.steps).toEqual([{ kind: "where", dataset: "rent", cmp: "top", x: "change" }]);
    expect(serializeSearch(s).steps).toBe("w.rent.top.change");
    expect(parseSearch({ steps: "w.dcwp.any" }).steps).toEqual([{ kind: "where", dataset: "dcwp", cmp: "any" }]);
    // Bad comparisons, bad ids and a second join are dropped; a bad x is ignored.
    expect(parseSearch({ steps: "w.dcwp.near" }).steps).toEqual([]);
    expect(parseSearch({ steps: "w.Bad_Id.top" }).steps).toEqual([]);
    expect(parseSearch({ steps: "w.dcwp.any~w.rent.top" }).steps).toHaveLength(1);
    expect(parseSearch({ steps: "w.dcwp.vs.BAD!" }).steps).toEqual([{ kind: "where", dataset: "dcwp", cmp: "vs" }]);
  });
  test("from must precede year", () => {
    expect(parseSearch({ year: 2015, from: 2020 }).from).toBeUndefined();
  });
});

describe("format", () => {
  test("rules from the UI plan", () => {
    expect(usd(1530)).toBe("$1,530");
    expect(usd(1534, 208)).toBe("$1,530");
    expect(moeUsd(208)).toBe("± $208");
    expect(pct(28.46)).toBe("+28.5%");
    expect(pct(-2)).toBe("−2.0%");
    expect(pct(0.01)).toBe("0.0%");
    expect(count(148_210, true)).toBe("148k");
    expect(span(2024)).toBe("2020–24");
  });
});
