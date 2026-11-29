import { describe, expect, test } from "bun:test";
import {
  badCategoryName,
  cleanName,
  domainByName,
  fallbackCategory,
  fallbackDate,
  isArchived,
  judgeCategories,
  portalCategoryOk,
  sentenceCase,
} from "../src/sources/points/quality";
import {
  dedupe,
  disambiguate,
  PERSON,
  pickCat,
} from "../src/sources/points/tier2";
import type { PointSource } from "../src/sources/points/sources";
import TIER2 from "../src/sources/points/tier2.points.gen.json";

describe("category columns", () => {
  test("dates, identifiers, counts, places and people are never categories", () => {
    for (const n of [
      "effective_date",
      "filing_number",
      "start_time",
      "deficiency_number",
      "congressional_district",
      "top_vehicle_models_1",
      "thursday_opening_hours",
      "femafldz",
      "municipally_supplied_potable_water_outdoor_use_kgal",
      "swimming_pool_months_in_use",
      "constr_start",
      "fecal_coliform_top_sample_less_than_or_greater_than_result",
      "model",
      "wednsday",
      "subhauler_vehicle_count",
      "comparable_rental_3_net_operating_income",
      "yearqtr",
      "naics_code",
      "geom_source",
      "last_edited_user",
      "routeid",
      "wwtpname",
      "fuel_oil_1_use_kbtu",
      "worship_facility_computer",
      "outdoor_water_use_all_water",
    ])
      expect(badCategoryName(n)).toBe(true);
    for (const n of [
      "violation_type",
      "license_type",
      "status",
      "facility_type",
      "contract_type",
      "location_type_description",
      "inspection_type",
      "job_type",
    ])
      expect(badCategoryName(n)).toBe(false);
  });

  test("person columns are caught by name", () => {
    for (const n of [
      "middle_initial",
      "middle_initial_of_designated",
      "projectliaison",
      "owner_name",
      "applicant_last_name",
    ])
      expect(PERSON.test(n) || badCategoryName(n)).toBe(true);
  });

  test("values that are dates, numbers or one-off ids are rejected", () => {
    expect(
      judgeCategories(
        [
          { c: "2024-01-03", n: 5 },
          { c: "2024-01-04", n: 4 },
        ],
        6,
      ),
    ).toMatchObject({ ok: false, why: "values are dates" });
    expect(
      judgeCategories(
        [
          { c: "12", n: 5 },
          { c: "4", n: 4 },
          { c: "A", n: 1 },
        ],
        6,
      ),
    ).toMatchObject({ ok: false, why: "values are numbers or codes" });
    const ids = Array.from({ length: 500 }, (_, i) => ({ c: `X${i}`, n: 1 }));
    expect(judgeCategories(ids, 6).ok).toBe(false);
    expect(
      judgeCategories(
        [
          { c: "Unknown", n: 9 },
          { c: "A", n: 1 },
        ],
        6,
      ).ok,
    ).toBe(false);
    expect(
      judgeCategories(
        [
          { c: "Open", n: 70 },
          { c: "Closed", n: 25 },
          { c: "Pending", n: 5 },
        ],
        6,
      ).ok,
    ).toBe(true);
  });

  test("portal summaries that report the row count as the cardinality are not taken at their word", () => {
    const top = [
      { item: "Non CIP", count: "51048691" },
      { item: "Non Critical", count: "1987336" },
      { item: "Serious", count: "1202752" },
      { item: "Critical", count: "654147" },
    ];
    expect(
      portalCategoryOk({
        fieldName: "cip_jobs",
        dataTypeName: "text",
        cachedContents: {
          cardinality: "54892926",
          count: "54892926",
          non_null: "54892926",
          null: "0",
          top,
        },
      }),
    ).toBe(true);
    // An identifier with the same bogus summary still fails: its top 20 values cover almost nothing.
    expect(
      portalCategoryOk({
        fieldName: "permit_ref",
        dataTypeName: "text",
        cachedContents: {
          cardinality: "90000",
          non_null: "90000",
          top: Array.from({ length: 20 }, (_, i) => ({
            item: `P${i}X`,
            count: "1",
          })),
        },
      }),
    ).toBe(false);
  });

  test("portal summaries: too many values, or values that are dates, fail before any pull", () => {
    expect(
      portalCategoryOk({
        fieldName: "status",
        dataTypeName: "text",
        cachedContents: { cardinality: "5000" },
      }),
    ).toBe(false);
    expect(
      portalCategoryOk({
        fieldName: "status",
        dataTypeName: "text",
        cachedContents: {
          cardinality: "3",
          top: [
            { item: "Open", count: "9" },
            { item: "Closed", count: "3" },
          ],
        },
      }),
    ).toBe(true);
    expect(
      portalCategoryOk({
        fieldName: "kind",
        dataTypeName: "text",
        cachedContents: {
          cardinality: "40",
          top: [
            { item: "2020-01-01", count: "9" },
            { item: "2020-02-01", count: "3" },
          ],
        },
      }),
    ).toBe(false);
  });

  test("the inventory's choice wins when usable, else a type or status column", () => {
    const cols = [
      { fieldName: "filing_number", dataTypeName: "text" },
      { fieldName: "owner_name", dataTypeName: "text" },
      {
        fieldName: "permit_status",
        dataTypeName: "text",
        cachedContents: { cardinality: "4" },
      },
      {
        fieldName: "work_type",
        dataTypeName: "text",
        cachedContents: { cardinality: "9" },
      },
    ];
    expect(pickCat(cols, ["filing_number", "owner_name"], new Set())).toBe(
      "work_type",
    );
    expect(pickCat(cols, ["permit_status"], new Set())).toBe("permit_status");
    expect(
      fallbackCategory(
        [{ fieldName: "notes", dataTypeName: "text" }],
        () => false,
      ),
    ).toBeUndefined();
  });

  test("a date column is found when the inventory's is untyped, never an expiry", () => {
    expect(
      fallbackDate([
        { fieldName: "expiration_date", dataTypeName: "calendar_date" },
        { fieldName: "issue_date", dataTypeName: "calendar_date" },
      ]),
    ).toBe("issue_date");
    expect(
      fallbackDate([
        { fieldName: "expiration_date", dataTypeName: "calendar_date" },
      ]),
    ).toBeUndefined();
  });

  test("no generated source keeps a junk or person category", () => {
    for (const s of TIER2 as PointSource[])
      if (s.cat)
        expect([
          s.dataset,
          badCategoryName(s.cat) || PERSON.test(s.cat),
        ]).toEqual([s.dataset, false]);
  });
});

describe("names, domains and freshness", () => {
  test("names lose underscores and shouting but keep acronyms", () => {
    expect(cleanName("TAX_LOT_POLYGON")).toBe("Tax lot polygon");
    expect(cleanName("DOHMH School Cafeteria Inspections (Historical)")).toBe(
      "DOHMH School Cafeteria Inspections (historical)",
    );
    expect(
      cleanName(
        "Food Service Establishment Inspections: Beginning 2005 (INACTIVE)",
      ),
    ).toBe(
      "Food Service Establishment Inspections: Beginning 2005 (historical)",
    );
    expect(sentenceCase("DOB ELEVATOR VIOLATIONS IN NYC")).toBe(
      "DOB elevator violations in NYC",
    );
    expect(sentenceCase("Mixed Case")).toBe("Mixed Case");
  });

  test("the name decides the domain when it names the thing", () => {
    expect(domainByName("DOB Safety Violations")).toBe("buildings");
    expect(domainByName("NYPD Criminal Court Summons")).toBe("safety");
    expect(domainByName("Parking Meters Locations and Status")).toBe("transit");
    expect(domainByName("Something else")).toBeUndefined();
  });

  test("archived: marked so, or untouched for three years", () => {
    const now = new Date("2026-11-29");
    expect(isArchived("Leaning Bars (Historical)", "2026-01-01", now)).toBe(
      true,
    );
    expect(isArchived("Tourism Grants", "2017-09-18", now)).toBe(true);
    expect(isArchived("Street Seats", "2025-06-01", now)).toBe(false);
  });

  test("duplicates: same agency keeps the dated, larger table; different agencies are named", () => {
    const src = (dataset: string, id: string, dated: boolean): PointSource => ({
      dataset,
      name: "E-Designations",
      parts: [{ id }],
      date: dated ? { col: "d", kind: "date" } : null,
      loc: { kind: "zip", zip: "z" },
      measures: { records: "count" },
      from: 2000,
    });
    const inv = new Map([
      ["a", { agency: "DCP", rows: "11000" }],
      ["b", { agency: "DCP", rows: "14000" }],
    ]);
    expect([
      ...dedupe([src("e", "a", false), src("e-2", "b", true)], inv),
    ]).toEqual([["e", "e-2"]]);
    const two = [src("t", "a", false), src("t-2", "b", false)];
    const inv2 = new Map([
      ["a", { agency: "MBP", rows: "45" }],
      ["b", { agency: "BKBP", rows: "23" }],
    ]);
    expect(dedupe(two, inv2).size).toBe(0);
    expect(two.map((s) => s.name)).toEqual([
      "E-Designations (MBP)",
      "E-Designations (BKBP)",
    ]);
    expect(
      disambiguate([{ name: "X" }, { name: "X", archived: true as const }]).map(
        (e) => e.name,
      ),
    ).toEqual(["X", "X (historical)"]);
  });
});
