import { describe, expect, test } from "bun:test";
import { followUp, placeOf, comparedOf, barTurn, inspectionAsked } from "../src/lib/followup";
import type { Places } from "../src/lib/data";
import type { Query } from "@bludhaven/schema";

describe("followup", () => {
  const places = {
    tract: {},
    borough: { "3": ["Brooklyn", -73.95, 40.65] },
    nta: {
      BK0301: ["Bedford-Stuyvesant (West)", "Brooklyn", -73.94, 40.68],
      BK0302: ["Bedford-Stuyvesant (East)", "Brooklyn", -73.92, 40.685],
      BK0401: ["Bushwick (West)", "Brooklyn", -73.92, 40.7],
      BK0402: ["Bushwick (East)", "Brooklyn", -73.91, 40.69],
    },
    zip: {},
  } as unknown as Places;

  describe("a follow-up is read against the question before it", () => {
    const first = "is crime going up in bed stuy";
    const ctx = { q: first, place: placeOf(first, places) };
    test("the last question's place, by name", () => {
      expect(ctx.place).toMatch(/^Bedford-Stuyvesant/);
    });
    test("a follow-up with no place is about that place, and says so", () => {
      const f = followUp("what sort of crimes?", ctx, places);
      expect(f.q).toBe(`what sort of crimes in ${ctx.place}`);
      expect(f.about).toBe(ctx.place);
      expect(followUp("where did the murders happen", ctx, places).q).toBe(
        `where did the murders happen in ${ctx.place}`,
      );
    });
    test("a follow-up that names its own place is left as typed", () => {
      expect(followUp("rats in Bushwick", ctx, places)).toEqual({ q: "rats in Bushwick" });
      expect(followUp("noise near 350 5th Ave", ctx, places)).toEqual({ q: "noise near 350 5th Ave" });
    });
    test('"what about Bushwick" asks the last question for Bushwick', () => {
      expect(followUp("what about Bushwick?", ctx, places).q).toBe("is crime going up in Bushwick");
      expect(followUp("and bushwick", ctx, places).q).toBe("is crime going up in bushwick");
    });
    test("with no place before, the follow-up is the question as typed", () => {
      expect(followUp("what sort of crimes", { q: "is crime going up" }, places)).toEqual({ q: "what sort of crimes" });
    });
  });

  describe("a follow-up keeps what the last question asked about, not only where", () => {
    const safe = { q: "is Bushwick safe", place: placeOf("is Bushwick safe", places) };
    const crime = { q: "is crime going up in bed stuy", place: placeOf("is crime going up in bed stuy", places) };
    test('"why" asks why of the last question', () => {
      // "Why is Bushwick safe" would assume the answer was yes: a yes-or-no question gets "why" after it.
      expect(followUp("why?", safe, places).q).toBe("is Bushwick safe, why");
      expect(followUp("ok but why is that", crime, places).q).toBe("is crime going up in bed stuy, why is that");
      expect(followUp("why?", { q: "noise in Williamsburg", place: placeOf("noise in Williamsburg", places) }, places).q).toBe("why noise in Williamsburg");
    });
    test("a turn of conversation is the last question with that turn", () => {
      expect(followUp("what about at night", safe, places).q).toBe("is Bushwick safe, at night");
      expect(followUp("where exactly?", safe, places).q).toBe("is Bushwick safe, where exactly");
      expect(followUp("show me on the map", safe, places).q).toBe("is Bushwick safe, show me on the map");
      expect(followUp("is that normal?", safe, places).q).toBe("is Bushwick safe, is that normal");
      expect(followUp("last year", safe, places).q).toBe("is Bushwick safe, last year");
    });
    test("a time or an hour lasts until another is asked; other turns belong to one answer", () => {
      const night = { q: "is Bushwick safe, at night", place: safe.place };
      expect(followUp("last year", night, places).q).toBe("is Bushwick safe, at night, last year");
      expect(followUp("on weekends", night, places).q).toBe("is Bushwick safe, on weekends");
      const where = { q: "is Bushwick safe, where exactly", place: safe.place };
      expect(followUp("last year", where, places).q).toBe("is Bushwick safe, last year");
      const why = { q: "why is Bushwick safe", place: safe.place };
      expect(followUp("what about Bed-Stuy", why, places).q).toBe("is Bed-Stuy safe");
      const why2 = { q: "is Bushwick safe, why", place: safe.place };
      expect(followUp("what about at night", why2, places).q).toBe("is Bushwick safe, at night");
    });
    test("a place alone swaps the place where it was said, keeping the topic", () => {
      expect(followUp("what about Bed-Stuy?", safe, places).q).toBe("is Bed-Stuy safe");
      expect(followUp("Bed-Stuy?", safe, places).q).toBe("is Bed-Stuy safe");
      expect(followUp("and in Bushwick", crime, places).q).toBe("is crime going up in Bushwick");
    });
    test('"compare to" asks the last question of both places', () => {
      expect(followUp("compare to Bushwick", crime, places).q).toBe(`is crime going up in ${crime.place} vs Bushwick`);
      expect(followUp("how does it compare with Bed-Stuy?", safe, places).q).toBe(`is ${safe.place} vs Bed-Stuy safe`);
      expect(followUp("how does it compare to the city", safe, places).q).toBe("is Bushwick safe");
      expect(followUp("vs Bed-Stuy", safe, places).q).toBe(`is ${safe.place} vs Bed-Stuy safe`);
    });
    test("a new topic is asked in the last place, with what lasts from before", () => {
      expect(followUp("what about rent", safe, places).q).toBe(`rent in ${safe.place}`);
      expect(followUp("and murders", crime, places).q).toBe(`murders in ${crime.place}`);
      expect(followUp("what about shootings", { q: "is Bushwick safe, last year", place: safe.place }, places).q).toBe(
        `shootings in ${safe.place}, last year`,
      );
    });
    test("words that only add to the last question are asked with it", () => {
      expect(followUp("what about for someone walking alone", safe, places).q).toBe(
        "is Bushwick safe, for someone walking alone",
      );
      expect(followUp("which buildings are worst", { q: "heat complaints in Brooklyn" }, places).q).toBe(
        "heat complaints in Brooklyn, which buildings are worst",
      );
    });
  });

  describe("a corner is the place a follow-up is about (QA-277)", () => {
    test("the two streets, not a neighborhood sharing a street's name", () => {
      expect(placeOf("Broadway & Wall St", places)).toBe("Broadway & Wall St");
      expect(placeOf("34th and 5th", places)).toBe("34th & 5th");
    });
  });

  describe("words that point back at the place asked about", () => {
    const ctx = { q: "most noise complaints in Bedford-Stuyvesant", place: "Bedford-Stuyvesant" };
    test("are the last place, not a new one", () => {
      expect(followUp("by race in these tracts", ctx, places).q).toBe(
        "most noise complaints in Bedford-Stuyvesant, by race",
      );
      expect(followUp("rats there?", ctx, places).q).toBe("rats in Bedford-Stuyvesant");
      expect(placeOf("by race in these tracts", places)).toBeUndefined();
    });
    test("a way to cut the answer after 'in' is not a place", () => {
      expect(followUp("in ethnic demographic in these tracts", ctx, places).q).toBe(
        "most noise complaints in Bedford-Stuyvesant, in ethnic demographic",
      );
      expect(followUp("in a table", ctx, places).q).toBe("most noise complaints in Bedford-Stuyvesant, in a table");
    });
  });

  test("a place found by one of its words is named as typed (QA re-test 76)", () => {
    // "Washington" is a word of two neighborhood names, not the name the person typed.
    const wh = {
      ...places,
      nta: {
        MN1201: ["Washington Heights (South)", "Manhattan", -73.94, 40.84],
        MN1202: ["Washington Heights (North)", "Manhattan", -73.935, 40.855],
      },
    } as unknown as Places;
    expect(placeOf("Washington Square", wh)).toBe("Washington Square");
    expect(placeOf("rats near Washington Square", wh)).toBe("Washington Square");
    expect(placeOf("Washington Heights", wh)).toBe("Washington Heights");
  });

  test("a written address is the place, not a neighborhood guessed from one of its words", () => {
    expect(placeOf("has anyone at 1 Stuyvesant Oval complained about no heat this winter?", places)).toBe("1 Stuyvesant Oval");
  });

  describe("a written address after 'at' is the place, not a corner (QA-347)", () => {
    test("a lane follow-up keeps the address alone", () => {
      expect(placeOf("any evictions at 350 5th ave", places)).toBe("350 5th ave");
      expect(placeOf("broadway & wall st", places)).toBe("broadway & wall st");
    });
  });

  test("a turn of the conversation keeps the place and replaces the last turn of its kind", () => {
    const astoria = { ...places, nta: { ...places.nta, QN0101: ["Astoria", "Queens", -73.9, 40.77] } } as unknown as Places;
    expect(followUp("what about in the morning", { q: "noise complaints in Astoria, at night", place: "Astoria" }, astoria).q).toBe(
      "noise complaints in Astoria, in the morning",
    );
  });

  test("a comparison's follow-up box names every place compared", () => {
    expect(comparedOf("Bed-Stuy vs Bushwick", places)).toBe("Bedford-Stuyvesant vs Bushwick");
    expect(comparedOf("rats in Bushwick", places)).toBeUndefined();
  });

  describe("in the search bar, only a reply to the answer is read as a follow-up", () => {
    const ctx = { q: "rats in bed stuy", place: placeOf("rats in bed stuy", places) };
    const bar = (t: string) => barTurn(t, followUp(t, ctx, places));
    test("another place asked as a reply, a time or a why", () => {
      expect(bar("what about Bushwick?")).toBe(true);
      expect(bar("and Bushwick?")).toBe(true);
      expect(bar("at night?")).toBe(true);
      expect(bar("why?")).toBe(true);
    });
    test("a place, an address or a measure typed plainly is a new search", () => {
      expect(bar("Bushwick")).toBe(false);
      expect(bar("350 5th Ave")).toBe(false);
      expect(bar("noise complaints")).toBe(false);
      expect(bar("add housing code violations")).toBe(false);
      expect(bar("noise in Bushwick")).toBe(false);
    });
  });
});

describe("followup-set", () => {
  const records = (dataset: string, cat: string): Query => ({
    op: "records",
    entities: [{ kind: "nta", id: "QN0101" }],
    time: { kind: "latest" },
    norm: { kind: "raw" },
    measures: [{ dataset, cat }],
  });

  describe("a follow-up asked of the places an answer listed", () => {
    const shops = {
      q: "smoke shops in astoria",
      place: "Astoria",
      query: records("kinds", "dcwp-tobacco-retail-dealer"),
    };
    test("a measure the places don't have is said so, with what is held, never searched as typed", () => {
      for (const t of ["that's failing health safety", "which ones failed inspections", "any of them with a C grade?"]) {
        const f = followUp(t, shops, undefined);
        expect(f.q).toBeUndefined();
        if (f.say === undefined) throw new Error("expected a reply");
        expect(f.say).toMatch(/^Smoke shops aren't graded/);
        expect(f.offers[0]).toBe("failing restaurants in Astoria");
        expect(f.join).toEqual({ q: "smoke shops in astoria", cat: "failing" });
      }
    });
    test("restaurants have grades: the same words ask for the failing ones there", () => {
      const food = { q: "restaurants in astoria", place: "Astoria", query: records("restaurants", "all") };
      expect(followUp("which ones are failing", food, undefined).q).toBe("failing restaurants in Astoria");
      expect(followUp("show me the closed ones", food, undefined).q).toBe("closed restaurants in Astoria");
      expect(followUp("which have the best grades", food, undefined).q).toBe(
        "restaurants with the best grades in Astoria",
      );
    });
    test("of other shops, closed is opening hours, not an inspection", () => {
      expect(followUp("which ones are closed on sunday", shops, undefined).say).toBeUndefined();
    });
    test("violations alone, after a measure of an area, are housing violations, not restaurants", () => {
      const rent = { q: "rent in astoria", place: "Astoria", query: records("rent", "median") };
      expect(followUp("violations?", rent, undefined).q).not.toMatch(/restaurants/);
      expect(followUp("health inspections?", rent, undefined).q).toBe("restaurants in Astoria");
    });
    test("inspection words, and whether they name the Health Department's", () => {
      expect(inspectionAsked("that's failing health safety")).toEqual({ cat: "failing", health: true });
      expect(inspectionAsked("violations")).toEqual({ cat: "failing", health: false });
      expect(inspectionAsked("a B grade")?.cat).toBe("all");
      expect(inspectionAsked("noise")).toBeUndefined();
    });
  });
});
