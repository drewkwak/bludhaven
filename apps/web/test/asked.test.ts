import { describe, expect, test } from "bun:test";
import { askedNames, askedOnLot, cleanAsked, namesParam } from "../src/lib/asked";
import { askedTitle, sameAddress } from "../src/lib/askedName";
import { dropGone, nameEntities } from "../src/features/compare/names";
import type { EntityRef } from "../src/features/compare/grammar";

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
    expect(sameAddress("350 5th Avenue", "350 5TH AVE")).toBe(true);
    expect(sameAddress("350 5th Ave", "338 5 AVENUE")).toBe(false);
  });
  test("names for a link line up with the entities", () => {
    expect(namesParam([undefined, undefined])).toBeUndefined();
    expect(namesParam(["350 5th Avenue", undefined, "350 5 Ave, Manhattan 10118"])).toBe(
      "350 5th Avenue||350 5 Ave",
    );
  });
});

describe("compare names each home by the address asked for", () => {
  const es: { ref: EntityRef; title: string; listed?: string; asked?: string }[] = [
    { ref: { kind: "lot" as const, id: "1009720001" }, title: "1 Stuyvesant Oval" },
    { ref: { kind: "lot" as const, id: "1008350041" }, title: "338 5th Avenue" },
    { ref: { kind: "tract" as const, id: "36047022700" }, title: "Census tract 227" },
  ];
  const asked = es.map((e) => e.ref);
  test("a lot listed under another address keeps it beside the asked one; a tract shown for an address says so", () => {
    const out = nameEntities(es, asked, ["1 Stuyvesant Oval", "350 5 Ave", "100 Centre St"]);
    expect(out.map((e) => [e.title, e.listed])).toEqual([
      ["1 Stuyvesant Oval", undefined],
      ["350 5th Avenue", "338 5th Avenue"],
      ["100 Centre Street", "Census tract 227"],
    ]);
    expect(askedNames(out)).toEqual([undefined, "350 5th Avenue", "100 Centre Street"]);
  });
  test("a landmark keeps its name over the address typed (QA-206)", () => {
    const esb: { ref: EntityRef; title: string; listed: string; asked?: string } = { ref: { kind: "lot", id: "1008350041" }, title: "Empire State Building", listed: "338 5th Avenue" };
    expect(nameEntities([esb], [esb.ref], ["350 5 Ave"])[0]).toEqual({ ...esb, asked: "350 5th Avenue" });
    // The tax lot's own address typed says nothing new.
    expect(nameEntities([esb], [esb.ref], ["338 5th Ave"])[0]).toEqual(esb);
  });
  test("names follow the entities, not their order, and junk is ignored", () => {
    const out = nameEntities([es[1]!, es[0]!], asked.slice(0, 2), ["Main Street", "350 5 Ave"]);
    expect(out.map((e) => e.title)).toEqual(["350 5th Avenue", "1 Stuyvesant Oval"]);
  });
});

describe("dropGone (a compare link naming a home the city's files don't have)", () => {
  const lot = (id: string, gone = false) => ({ e: { ref: { kind: "lot", id } as EntityRef, title: `Lot ${id}`, gone, missing: gone ? "This tax lot is not in the city's lot file." : undefined } });
  test("leaves the missing lot out and keeps names lined up", () => {
    const all = [lot("1999999999", true), lot("1008350041")];
    const r = dropGone(all, all.map((x) => x.e.ref), ["1 Nowhere St", "350 5th Avenue"]);
    expect(r.kept.map((x) => x.e.ref.id)).toEqual(["1008350041"]);
    expect(r.names).toEqual(["350 5th Avenue"]);
    expect(r.notFound).toEqual([{ ref: { kind: "lot", id: "1999999999" }, title: "Lot 1999999999", why: "This tax lot is not in the city's lot file." }]);
  });
  test("nothing gone, nothing changes", () => {
    const all = [lot("1"), lot("2")];
    const r = dropGone(all, all.map((x) => x.e.ref));
    expect(r.kept).toHaveLength(2);
    expect(r.names).toBeUndefined();
    expect(r.notFound).toEqual([]);
  });
});

describe("askedOnLot", () => {
  const lot = { a: "338 5 AVENUE", aka: ["350 5 AVENUE", "1 WEST 33 STREET"] };
  test("takes an address the lot is listed under", () => {
    expect(askedOnLot("350 5th Ave", lot)).toBe(true);
    expect(askedOnLot("1 W 33rd St", lot)).toBe(true);
  });
  test("refuses words that aren't one of its addresses", () => {
    expect(askedOnLot("Condemned Avoid This Building", lot)).toBe(false);
    expect(askedOnLot("999 Fake St", lot)).toBe(false);
  });
});
