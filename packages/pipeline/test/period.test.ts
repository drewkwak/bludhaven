import { describe, expect, test } from "bun:test";
import { namedPeriod, periodOf } from "../src/sources/points/period";
import { pointSource } from "../src/sources/points/sources";
import type { PointSource } from "../src/sources/points/sources";

describe("the period a title names", () => {
  test("a single year, a school or fiscal year, a calendar year", () => {
    expect(namedPeriod("1995 Street Tree Census")).toEqual({ year: 1995, label: "1995" });
    expect(namedPeriod("2012 - 2013 School Locations")).toEqual({ year: 2013, label: "2012–13" });
    expect(namedPeriod("DOF: Condominium Comparable Rental Income – Manhattan – FY 2011/2012")).toEqual({
      year: 2012,
      label: "2011–12",
    });
    expect(namedPeriod("Energy and Water Data Disclosure for Local Law 84 2021 (Data for Calendar Year 2020)")).toEqual(
      { year: 2020, label: "2020" },
    );
    expect(
      namedPeriod("Department for the Aging (NYC Aging) - Senior Center Local Law 140 Provider Data - FY 2020"),
    ).toEqual({ year: 2020, label: "2020" });
  });

  test("a series, a law, a range or several years name none", () => {
    expect(namedPeriod("MTA Subway Station Monthly Ridership: Beginning February 2017")).toBeUndefined();
    expect(namedPeriod("Local Law 8 of 2020 – Complaints of Illegal Parking")).toBeUndefined();
    expect(namedPeriod("Oil and Gas Summary Production Data: 1967-1999")).toBeUndefined();
    expect(namedPeriod("Prevention Agenda 2019-2024 Tracking Indicators: County Trend Data")).toBeUndefined();
    expect(namedPeriod("DOHMH School Cafeteria Inspections (2020-Present)")).toBeUndefined();
    expect(namedPeriod("Restaurant inspections")).toBeUndefined();
  });
});

describe("generated sources dated by their title", () => {
  const base: PointSource = {
    dataset: "x",
    name: "x",
    parts: [{ id: "aaaa-bbbb" }],
    date: null,
    loc: { kind: "latlon", lat: "a", lon: "b" },
    measures: { records: "count" },
    from: 2000,
  };

  test("a snapshot takes the named year; a live dated source is left alone", () => {
    expect(periodOf(base, "1995 Street Tree Census", true)).toEqual({
      from: 1995,
      snapshotYear: 1995,
      snapshotLabel: "1995",
    });
    expect(
      periodOf({ ...base, date: { col: "d", kind: "date" } }, "MTA Subway Entrances and Exits: 2024", false),
    ).toEqual({});
  });

  test("an archived list counted by a date inside it becomes one snapshot of its year, re-pulled once", () => {
    const p = periodOf(
      { ...base, date: { col: "open_date", kind: "date" }, whole: true },
      "2012 - 2013 School Locations",
      true,
    );
    expect(p).toMatchObject({ date: null, snapshotYear: 2013, snapshotLabel: "2012–13", revision: 1, from: 2000 });
    expect(p.whole).toBeUndefined();
  });

  test("the source list applies it", () => {
    expect(pointSource("1995-street-tree-census")).toMatchObject({ date: null, snapshotYear: 1995, from: 1995 });
    expect(pointSource("2012-2013-school-locations")).toMatchObject({ date: null, snapshotYear: 2013 });
    expect(pointSource("tax-lot-polygon")?.snapshotYear).toBeUndefined();
  });
});
