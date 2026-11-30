import { describe, expect, test } from "bun:test";
import {
  bblsIn,
  energyGrade,
  energyOf,
  factsOf,
  leadClass,
  lotColumn,
  lotsOf,
  shedPermitLive,
  shedsOf,
  STATUS_SOURCES,
  vacateOpen,
} from "../src/sets/lotstatus";

const src = (k: string) => STATUS_SOURCES.find((s) => s.key === k)!;
const bins = new Map([["3023048", "3010240074"]]);

describe("lotstatus", () => {
  test("Local Law 33 letters from the ENERGY STAR score", () => {
    expect([
      energyGrade(85),
      energyGrade(84),
      energyGrade(70),
      energyGrade(55),
      energyGrade(54),
      energyGrade(null),
    ]).toEqual(["A", "B", "B", "C", "D", null]);
  });

  test("LL84 cells listing several lots name each one", () => {
    expect(bblsIn("1-00001-0001; 1000010002")).toEqual(["1000010001", "1000010002"]);
    expect(bblsIn("3010240074.0")).toEqual(["3010240074"]);
    expect(bblsIn("Not Available")).toEqual([]);
  });

  test("rows are placed by bbl, then borough/block/lot, then BIN", () => {
    expect(lotsOf({ bbl: "3010240074" }, bins)).toEqual(["3010240074"]);
    expect(lotsOf({ boro: "Queens", block: "16114", lotno: "2" }, bins)).toEqual(["4161140002"]);
    expect(lotsOf({ bin: "3023048" }, bins)).toEqual(["3010240074"]);
    expect(lotsOf({ bin: "9999999" }, bins)).toEqual([]);
    expect(lotColumn({ bin: "bin_number" })).toBe("bin_number");
    expect(lotColumn({ boro: "borough", block: "block", lotno: "lot" })).toBe("block");
    expect(lotColumn({ boro: "borough" })).toBeNull();
  });

  test("lead classes, worst first", () => {
    expect(leadClass("Lead")).toBe("lead");
    expect(leadClass("Galvanized Requiring Replacement")).toBe("galvanized");
    expect(leadClass("Unknown - Lead Status Unknown")).toBe("unknown");
    expect(leadClass("Non-Lead")).toBe("non-lead");
    const f = factsOf(
      src("lead"),
      [
        { bbl: "1000010101", material: "Non-Lead", record: "Verified" },
        { bbl: "1000010101", material: "Galvanized Requiring Replacement", record: "Not Verified" },
      ],
      bins,
    );
    expect(f.get("1000010101")).toEqual({
      class: "galvanized",
      material: "Galvanized Requiring Replacement",
      record: "Not Verified",
      lines: 2,
    });
  });

  test("a shed is up while a permit is issued and unexpired; it dates from its job's first permit", () => {
    const today = "2026-11-30";
    expect(shedPermitLive({ status: "Permit Issued", expires: "2027-01-01T00:00:00.000" }, today)).toBe(true);
    expect(shedPermitLive({ status: "Signed-off", expires: "2027-01-01T00:00:00.000" }, today)).toBe(false);
    expect(shedPermitLive({ status: "Permit Issued", expires: "2026-06-01T00:00:00.000" }, today)).toBe(false);
    const f = shedsOf(
      [
        {
          job: "M0-I1",
          status: "Permit Issued",
          issued: "2021-03-01T00:00:00.000",
          expires: "2022-03-01T00:00:00.000",
        },
        {
          job: "M0-I1",
          status: "Permit Issued",
          issued: "2026-03-01T00:00:00.000",
          expires: "2027-03-01T00:00:00.000",
        },
        {
          job: "M1-I1",
          status: "Permit Issued",
          issued: "2025-05-01T00:00:00.000",
          expires: "2027-05-01T00:00:00.000",
        },
        { job: "OLD", status: "Permit Issued", issued: "2018-03-01T00:00:00.000", expires: "2019-03-01T00:00:00.000" },
      ],
      today,
    );
    expect(f).toEqual({ since: "2021-03-01", jobs: 2, job: "M0-I1", expires: "2027-03-01" });
    expect(
      shedsOf(
        [
          {
            job: "OLD",
            status: "Permit Issued",
            issued: "2018-03-01T00:00:00.000",
            expires: "2019-03-01T00:00:00.000",
          },
        ],
        today,
      ),
    ).toBeNull();
  });

  test("vacate orders: open unless rescinded after taking effect", () => {
    expect(vacateOpen({ effective: "2025-10-15T00:00:00.000", rescinded: "2025-01-07T00:00:00.000" })).toBe(true);
    expect(vacateOpen({ effective: "2024-10-15T00:00:00.000", rescinded: "2025-01-07T00:00:00.000" })).toBe(false);
    const f = factsOf(
      src("vacate"),
      [
        { bbl: "4098030009", effective: "2025-10-15T00:00:00.000", type: "Partial", reason: "Fire Damage", units: "2" },
        {
          bbl: "4098030009",
          effective: "2020-01-01T00:00:00.000",
          rescinded: "2020-05-01T00:00:00.000",
          type: "Entire",
          reason: "Illegal Occupancy",
          units: "1",
        },
      ],
      bins,
    )!.get("4098030009")!;
    expect(f.open).toBe(1);
    expect(f.open_units).toBe(2);
    expect(f.orders).toEqual([
      ["2025-10-15", "Partial", "Fire Damage", 2, null],
      ["2020-01-01", "Entire", "Illegal Occupancy", 1, "2020-05-01"],
    ]);
  });

  test("facade: the latest cycle wins, then the latest filing", () => {
    const f = factsOf(
      src("facade"),
      [
        {
          boro: "Queens",
          block: "16114",
          lotno: "2",
          cycle: "9",
          filed: "2021-01-01T00:00:00.000",
          status: "SWARMP",
          prior: "SAFE",
        },
        {
          boro: "Queens",
          block: "16114",
          lotno: "2",
          cycle: "10",
          filed: "2025-03-01T00:00:00.000",
          status: "UNSAFE",
          prior: "SWARMP",
        },
        { boro: "Queens", block: "16114", lotno: "2", cycle: "8", filed: "2026-01-01T00:00:00.000", status: "SAFE" },
      ],
      bins,
    );
    expect(f.get("4161140002")).toEqual({ cycle: 10, filed: "2025-03-01", status: "UNSAFE", prior: "SWARMP" });
  });

  test("boilers: each boiler's latest report, placed by BIN", () => {
    const f = factsOf(
      src("boiler"),
      [
        { bin: "3023048", boiler: "A", inspected: "05/30/2017 00:00:00", defects: "Yes" },
        { bin: "3023048", boiler: "A", inspected: "06/01/2025 00:00:00", defects: "No" },
        { bin: "3023048", boiler: "B", inspected: "01/10/2023 00:00:00", defects: "Yes" },
      ],
      bins,
    );
    expect(f.get("3010240074")).toEqual({ boilers: 2, latest: "2025-06-01", oldest: "2023-01-10", defects: 1 });
  });

  test("landmarks: outbuildings don't describe the lot, and lots in neither list are left out", () => {
    const f = factsOf(
      src("landmark"),
      [
        {
          bbl: "3066920018",
          kind: "Garage",
          district: "Fiske Terrace-Midwood Park Historic District",
          built: "c. 1912",
          style: "Not determined",
          use: "Outbuilding, garage",
          lm: "0",
        },
        {
          bbl: "3066920018",
          kind: "Freestanding house",
          district: "Fiske Terrace-Midwood Park Historic District",
          built: "c. 1908",
          style: "Colonial Revival",
          use: "Dwelling",
          material: "Wood Frame",
          lm: "0",
        },
        { bbl: "3000000001", kind: "Garage", district: "0", lm: "0" },
      ],
      bins,
    );
    expect(f.get("3066920018")).toEqual({
      landmark: null,
      district: "Fiske Terrace-Midwood Park Historic District",
      built: "c. 1908",
      style: "Colonial Revival",
      use: "Dwelling",
      material: "Wood Frame",
    });
    expect(f.has("3000000001")).toBe(false);
  });

  test("energy: the latest reporting year with a score, else the latest with energy use", () => {
    const f = factsOf(
      src("energy"),
      [
        { bbl: "1000010001", year: "2022-12-31T00:00:00.000", score: "60", eui: "80.1", type: "Multifamily Housing" },
        { bbl: "1000010001", year: "2023-12-31T00:00:00.000", score: "Not Available", eui: "90" },
        { bbl: "1000010001", year: "2024-12-31T00:00:00.000", score: "Not Available", eui: "Not Available" },
      ],
      bins,
    );
    expect(f.get("1000010001")).toEqual({
      year: "2022",
      score: 60,
      grade: "C",
      eui: 80.1,
      type: "Multifamily Housing",
    });
    const g = factsOf(
      src("energy"),
      [{ bbl: "1000010002", year: "2023-12-31T00:00:00.000", score: "Not Available", eui: "90" }],
      bins,
    );
    expect(g.get("1000010002")).toEqual({ year: "2023", score: null, grade: null, eui: 90, type: null });
  });

  test("every source documents its fields and selects no person-name column", () => {
    for (const s of STATUS_SOURCES) {
      expect(Object.keys(s.fields).length).toBeGreaterThan(0);
      for (const cols of Object.values(s.want))
        for (const c of cols)
          // CommonPlace's feature_name is a place's name (a residential complex), not a person's.
          if (c !== "feature_name")
            expect(c).not.toMatch(/owner|applicant|filer|respondent|grantee|qewi|_name$|contact|agent/);
    }
  });
});

test("certificates of occupancy: legal homes sum each building's latest certificate", () => {
  const f = factsOf(
    STATUS_SOURCES.find((s) => s.key === "cofo")!,
    [
      { bbl: "1009720001", bin: "1", issued: "2015-01-01T00:00:00.000", units: "100", type: "A1", kind: "Final" },
      { bbl: "1009720001", bin: "1", issued: "2021-02-19T00:00:00.000", units: "110", type: "A1", kind: "Temporary" },
      { bbl: "1009720001", bin: "2", issued: "2018-01-01T00:00:00.000", units: "300", type: "A1", kind: "Final" },
      { bbl: "1009720001", bin: "3", issued: "2019-01-01T00:00:00.000", type: "A2", kind: "Final" },
    ],
    new Map(),
  );
  expect(f.get("1009720001")).toEqual({
    issued: "2021-02-19",
    units: 410,
    buildings: 3,
    type: "A1",
    kind: "Temporary",
    count: 4,
  });
});

test("condo units fold into their block's one billing lot", async () => {
  const { condoFolder } = await import("../src/sets/lotstatus");
  const fold = condoFolder(["1003780001", "1003787501", "1004007501", "1004007502"]);
  expect(fold("1003781001")).toBe("1003787501");
  expect(fold("1003780001")).toBeUndefined();
  expect(fold("1004001001")).toBeUndefined();
});

test("tax breaks: the latest roll, one entry per code, units counted once", async () => {
  const { taxBreaksOf } = await import("../src/sets/lotstatus");
  const f = taxBreaksOf([
    { bbl: "1003781001", year: "2027", code: "5114", start: "+2012", years: "25" },
    { bbl: "1003781001", year: "2027", code: "5114", start: "+2012", years: "25" },
    { bbl: "1003781002", year: "2027", code: "5114", start: "+2012", years: "25" },
    { bbl: "1003781002", year: "2026", code: "1920", start: "+2010", years: "14" },
  ]);
  expect(f).toEqual({ year: 2027, programs: [["421-a", "5114", "421A 25 YR NO CAP", 2012, 2036, 2]], ends: 2036 });
});

test("a complex is named as people know it, not by its buildings' addresses", async () => {
  const { complexName } = await import("../src/sets/lotstatus");
  expect(
    complexName([
      "STUYVESANT TOWN 321 AVE C 319 AVE C 315 AVE C",
      "STUYVESANT TOWN - 278 FA/ 276 FA/ 274 FA",
      "STUYVESANT TOWN 3 STUYVESANT OVAL 1 STUYVESANT OVAL",
    ]),
  ).toBe("Stuyvesant Town");
  expect(complexName(["PARKCHESTER APARTMENTS"])).toBe("Parkchester Apartments");
  expect(complexName(["STUYVESANT GARDENS I BUILDING 5"])).toBe("Stuyvesant Gardens I");
  expect(complexName(["TRUMP BUILDING"])).toBe("Trump Building");
  expect(complexName(["UNION AVE - E 166TH STREET HOUSES BUILDING 6"])).toBe("Union Ave - E 166th Street Houses");
  expect(complexName(["830 AMSTERDAM AVENUE HOUSES"])).toBe("830 Amsterdam Avenue Houses");
  expect(complexName(["BELMONT-SUTTER AREA BUILDING 1"])).toBe("Belmont-Sutter Area");
  expect(complexName(["NYS FOOD AUCTION CTR"])).toBeNull();
  expect(complexName(["123 MAIN ST", "#4"])).toBeNull();
});

describe("energyOf (Nov 30 audit)", () => {
  const r = (bbl: string, year: string, score: string, gfa: string, name = "") => ({ bbl, year, score, gfa, eui: "80", type: name });
  test("this lot's own report beats one filed for several lots; the biggest floor area wins", () => {
    const f = energyOf([
      r("5000130008", "2025-12-31", "1", "120000", "one building"),
      r("5000130008", "2025-12-31", "44", "600000", "campus"),
      r("5000130008;5000130010", "2025-12-31", "90", "900000", "two lots"),
    ]);
    expect(f).toMatchObject({ year: "2025", score: 44, grade: "D" });
    expect(f?.shared).toBeUndefined();
  });
  test("a score filed only for several lots says how many", () => {
    const f = energyOf([
      r("1003230001", "2025-12-31", "Not Available", "500000"),
      r("1003230001;1003230002;1003240001;1003250001;1003260001", "2023-12-31", "65", "2000000"),
    ]);
    expect(f).toMatchObject({ year: "2023", score: 65, grade: "C", shared: 5 });
  });
});
