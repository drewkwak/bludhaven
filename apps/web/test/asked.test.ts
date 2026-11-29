import { describe, expect, test } from "bun:test";
import { askedNames, cleanAsked, namesParam } from "../src/lib/asked";
import { askedTitle, sameAddress } from "../src/lib/askedName";
import { nameEntities } from "../src/features/compare/names";

describe("the address the person asked for", () => {
  test("only an address is kept, without its borough and ZIP", () => {
    expect(cleanAsked("350 5 Ave, Manhattan 10118")).toBe("350 5 Ave");
    expect(cleanAsked("30-12 31st St")).toBe("30-12 31st St");
    expect(cleanAsked("Trump Tower")).toBeUndefined();
    expect(cleanAsked("<b>1 x</b>")).toBeUndefined();
    expect(cleanAsked(undefined)).toBeUndefined();
  });
  test("the same address in other words", () => {
    expect(askedTitle("350 5 Ave")).toBe("350 5th Avenue");
    expect(sameAddress("350 5th Ave", "350 5 AVENUE")).toBe(true);
    expect(sameAddress("406 Monroe Street", "406 MONROE ST")).toBe(true);
    expect(sameAddress("350 5th Ave", "338 5 AVENUE")).toBe(false);
  });
  test("names for a link line up with the entities", () => {
    expect(namesParam([undefined, undefined])).toBeUndefined();
    expect(namesParam(["406 Monroe Street", undefined, "350 5 Ave, Manhattan 10118"])).toBe(
      "406 Monroe Street||350 5 Ave",
    );
  });
});

describe("compare names each home by the address asked for", () => {
  const es = [
    { ref: { kind: "lot" as const, id: "3018200038" }, title: "406 Monroe Street" },
    { ref: { kind: "lot" as const, id: "1008350041" }, title: "338 5th Avenue" },
    { ref: { kind: "tract" as const, id: "36047022700" }, title: "Census tract 227" },
  ];
  const asked = es.map((e) => e.ref);
  test("a lot listed under another address keeps it beside the asked one; a tract shown for an address says so", () => {
    const out = nameEntities(es, asked, ["406 Monroe St", "350 5 Ave", "1200 Bedford Ave"]);
    expect(out.map((e) => [e.title, e.listed])).toEqual([
      ["406 Monroe Street", undefined],
      ["350 5th Avenue", "338 5th Avenue"],
      ["1200 Bedford Avenue", "Census tract 227"],
    ]);
    expect(askedNames(out)).toEqual([undefined, "350 5th Avenue", "1200 Bedford Avenue"]);
  });
  test("names follow the entities, not their order, and junk is ignored", () => {
    const out = nameEntities([es[1]!, es[0]!], asked.slice(0, 2), ["Main Street", "350 5 Ave"]);
    expect(out.map((e) => e.title)).toEqual(["350 5th Avenue", "406 Monroe Street"]);
  });
});
