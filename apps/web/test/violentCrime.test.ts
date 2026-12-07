import { describe, expect, test } from "bun:test";
import { parseQuery, serializeQuery } from "@bludhaven/schema";
import {
  extreme,
  isViolentQuery,
  mostSince,
  projected,
  total,
  violentAsked,
  violentQuery,
  YEARS,
  YTD,
} from "../src/lib/violentCrime";
import { findingAsked } from "../src/lib/questions";

describe("violent crime citywide (NYPD counts)", () => {
  test("the year to date matches NYPD's CompStat sum", () => {
    expect(total(YTD.now)).toBe(42360);
    expect(total(YTD.last)).toBe(43727);
  });
  test("full years are NYPD's published totals", () => {
    const at = (y: number) => {
      const r = YEARS.find((x) => x.year === y);
      return r ? total(r.c) : -1;
    };
    expect(at(2005)).toBe(44869);
    expect(at(2019)).toBe(36143);
    expect(at(2025)).toBe(47270);
    expect(YEARS.map((y) => y.year)).toEqual(Array.from({ length: 26 }, (_, i) => 2000 + i));
  });
  test("the pace scales the year to date by last year's full-year share", () => {
    expect(projected()).toBe(45792);
    expect(projected(YTD, [...YEARS, { year: YTD.year, c: YTD.now }])).toBeUndefined();
  });
  test("records on file", () => {
    expect(extreme("murder", "min")).toEqual({ year: 2017, n: 292 });
    expect(extreme("assault", "max")).toEqual({ year: 2025, n: 29838 });
    expect(mostSince(48171, 2024)).toBe(2002);
  });
  test("citywide wording is claimed; a place named is not", () => {
    for (const q of [
      "violent crime in nyc by year",
      "is violent crime at an all-time low",
      "Is violent crime in New York City at an all time low?",
      "is crime at a record low",
      "is violent crime going up",
      "violent crime over the past 20 years",
      "crímenes violentos en nueva york",
      "delitos violentos por año",
    ])
      expect(violentAsked(q)).toBe(true);
    for (const q of [
      "violent crime in bushwick",
      "violent crime in the bronx",
      "violent crime near 350 5th ave",
      "is crime going up in crown heights",
      "shootings this year vs last",
      "is bed-stuy safe",
    ])
      expect(violentAsked(q)).toBe(false);
  });
  test("a trend question about it is not sent to the analysis recipes", () => {
    expect(findingAsked("is violent crime going up")).toBe(false);
    expect(findingAsked("is crime going up in crown heights")).toBe(true);
  });
  test("its query reads back from the URL", () => {
    const q = violentQuery();
    const back = parseQuery(serializeQuery(q));
    expect(back && isViolentQuery(back)).toBe(true);
  });
});
