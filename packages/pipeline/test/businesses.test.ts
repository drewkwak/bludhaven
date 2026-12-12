import { describe, expect, test } from "bun:test";
import {
  businessFiles,
  category,
  realDay,
  companyName,
  dcwpBusinesses,
  foodBusinesses,
  kindFiles,
  linkSame,
  lotFiles,
  lotOf,
  nameEntry,
  nameFiles,
  sameName,
} from "../src/sets/businesses";

const v = (o: Record<string, unknown>) => ({
  camis: "50012345",
  dba: "GREENBERG'S BAGELS",
  boro: "Brooklyn",
  building: "123",
  street: "MAIN STREET",
  zip: "11201",
  cuisine: "Bagels/Pretzels",
  bbl: "3001230045",
  lat: "40.69",
  lon: "-73.99",
  crit: "Critical",
  ...o,
});

describe("businesses", () => {
  test("DOHMH violation rows become inspections, newest first", () => {
    const f = foodBusinesses([
      v({
        date: "2025-03-01T00:00:00.000",
        type: "Cycle Inspection / Initial Inspection",
        action: "Violations were cited in the following area(s).",
        code: "04L",
        desc: "Evidence of mice",
        score: "30",
        grade: "",
      }),
      v({
        date: "2025-03-01T00:00:00.000",
        type: "Cycle Inspection / Initial Inspection",
        action: "Violations were cited in the following area(s).",
        code: "06D",
        desc: "Food contact surface not sanitized",
        score: "30",
        grade: "",
      }),
      v({
        date: "2025-04-02T00:00:00.000",
        type: "Cycle Inspection / Re-inspection",
        action: "Violations were cited in the following area(s).",
        code: "10F",
        desc: "Non-food surface",
        crit: "Not Critical",
        score: "12",
        grade: "A",
      }),
      v({ date: "1900-01-01T00:00:00.000", type: "", action: "", code: "", score: "", grade: "" }),
    ]);
    expect(f.list).toHaveLength(1);
    const b = f.list[0]!;
    expect(b.inspections!.map((i) => [i[0], i[2], i[3], i[5]])).toEqual([
      ["2025-04-02", 12, "A", ["10F"]],
      ["2025-03-01", 30, null, ["04L", "06D"]],
    ]);
    expect(b.bbl).toBe("3001230045");
    expect(f.violations["04L"]).toEqual(["Evidence of mice", true]);
    expect(f.violations["10F"]![1]).toBe(false);
    const e = nameEntry(b, f.actions);
    expect(e.slice(0, 4)).toEqual(["50012345", "GREENBERG'S BAGELS", "123 MAIN STREET, Brooklyn", "A"]);
    // Its place, for a neighborhood typed after the name; none when the record has no point.
    expect(e.slice(4)).toEqual(b.lon != null && b.lat != null ? [b.lon, b.lat] : []);
    expect(nameEntry({ ...b, lon: -73.9981234, lat: 40.7574567 }, f.actions).slice(4)).toEqual([-73.99812, 40.75746]);
    expect(nameEntry({ ...b, lon: null, lat: null }, f.actions)).toHaveLength(4);
  });

  test("a closed restaurant is tagged X", () => {
    const f = foodBusinesses([
      v({
        date: "2025-05-01",
        type: "Cycle Inspection / Initial Inspection",
        action: "Establishment Closed by DOHMH. Violations were cited.",
        code: "04L",
        desc: "Mice",
        score: "45",
        grade: "",
      }),
      v({
        date: "2024-05-01",
        type: "Cycle Inspection / Initial Inspection",
        action: "Violations were cited",
        code: "04L",
        desc: "Mice",
        score: "10",
        grade: "A",
      }),
    ]);
    expect(nameEntry(f.list[0]!, f.actions)[3]).toBe("X");
  });

  test("people are never kept", () => {
    expect(companyName("JOHN SMITH")).toBe(false);
    expect(companyName("ACME HOME IMPROVEMENT LLC")).toBe(true);
    const lic = (o: Record<string, unknown>) => ({
      cat: "Home Improvement Contractor",
      nbr: "1",
      status: "Active",
      created: "2024-01-01",
      expires: "2026-02-28",
      building: "1",
      street: "X ST",
      boro: "QUEENS",
      ...o,
    });
    const d = dcwpBusinesses(
      [
        lic({ uid: "BA-1-2022", name: "JOHN SMITH" }),
        lic({ uid: "BA-2-2022", name: "JANE DOE", dba: "DOE'S HARDWARE" }),
        lic({ uid: "BA-3-2022", name: "ACME HOME IMPROVEMENT LLC" }),
        lic({ uid: "BA-4-2022", name: "SOMEONE INC" }),
      ],
      [
        {
          uid: "BA-3-2022",
          name: "ACME HOME IMPROVEMENT LLC",
          date: "2025-01-02",
          type: "Patrol",
          result: "No Violation Issued",
        },
      ],
      [
        {
          uid: "BA-3-2022",
          name: "ACME",
          date: "2025-02-03",
          cat: "Home Improvement",
          complaint: "Workmanship",
          result: "Refund",
          refund: "$1,200",
        },
      ],
      new Set(["BA-4-2022"]),
      "2020-01-01",
    );
    expect(d.map((b) => [b.id, b.name, b.legal ?? null])).toEqual([
      ["BA-2-2022", "DOE'S HARDWARE", null],
      ["BA-3-2022", "ACME HOME IMPROVEMENT LLC", null],
    ]);
    const acme = d[1]!;
    expect(acme.dcwp_inspections).toEqual([["2025-01-02", "Patrol", "No Violation Issued"]]);
    expect(acme.complaints).toEqual([["2025-02-03", "Home Improvement", "Workmanship", "Refund", 1200]]);
    expect(acme.boro).toBe("Queens");
  });

  test("the same business in both agencies is linked on one lot", () => {
    expect(sameName("GREENBERG'S BAGELS", "Greenbergs Bagels Inc")).toBe(true);
    expect(sameName("JOE'S PIZZA", "DUANE READE")).toBe(false);
    const f = foodBusinesses([
      v({ date: "2025-01-01", type: "Cycle", action: "x", code: "", score: "5", grade: "A" }),
    ]).list;
    const d = dcwpBusinesses(
      [
        {
          uid: "BA-9-2022",
          name: "GREENBERGS BAGELS CORP",
          cat: "Tobacco Retail Dealer",
          bbl: "3001230045",
          created: "2024-01-01",
        },
      ],
      [],
      [],
      new Set(),
      "2020-01-01",
    );
    expect(linkSame(f, d)).toBe(1);
    expect(f[0]!.same).toEqual(["BA-9-2022"]);
    expect(d[0]!.same).toEqual(["50012345"]);
  });

  test("the sitemap list holds the restaurant pages only, one id a line (license pages are noindex)", () => {
    const f = foodBusinesses([v({ date: "2025-01-01", type: "Cycle", action: "x", code: "", score: "5", grade: "A" })]);
    const d = dcwpBusinesses(
      [{ uid: "BA-9-2022", name: "GREENBERGS BAGELS CORP", cat: "Tobacco Retail Dealer", bbl: "3001230045", created: "2024-01-01" }],
      [],
      [],
      new Set(),
      "2020-01-01",
    );
    const out = businessFiles(f, d, 0, { x: "1" });
    expect(JSON.parse(out.files.get(`${out.base}sitemap/index.json`)!)).toEqual({ v: 1, shards: ["1.txt"], lots: 1 });
    expect(out.files.get(`${out.base}sitemap/1.txt`)).toBe("50012345\n");
  });

  test("names files list a business under each word's first two letters", () => {
    const files = nameFiles([
      ["1", "The Greenberg's Bagels", "", ""],
      ["2", "Bagel Boss", "", ""],
    ]);
    expect([...files.keys()].sort()).toEqual(["ba", "bo", "gr"]);
    expect(files.get("ba")!.map((e) => e[0])).toEqual(["2", "1"]);
  });
});

describe("lots files: the businesses a building page lists", () => {
  const lic = (o: Record<string, unknown>) => ({
    uid: "BA-9-2022",
    name: "GREENBERGS BAGELS CORP",
    cat: "Tobacco Retail Dealer",
    status: "Active",
    bbl: "3001230045",
    created: "2024-01-01",
    ...o,
  });
  const build = (food: Record<string, unknown>[], licenses: Record<string, unknown>[]) => {
    const f = foodBusinesses(food);
    const d = dcwpBusinesses(licenses, [], [], new Set(), "2020-01-01");
    linkSame(f.list, d);
    return { f, d, files: lotFiles(f.list, d, f.actions, f.violations, (b) => lotOf(b)) };
  };

  test("a restaurant on its lot, with only critical codes and the inspection type cut to Initial", () => {
    const { files } = build(
      [
        v({ date: "2025-03-01", type: "Cycle Inspection / Initial Inspection", action: "x", code: "04L", desc: "Mice", score: "30" }),
        v({ date: "2025-03-01", type: "Cycle Inspection / Initial Inspection", action: "x", code: "10F", desc: "Surface", crit: "Not Critical", score: "30" }),
      ],
      [],
    );
    const rows = files.get("300123")!.lots["3001230045"]!;
    expect(rows).toEqual([["50012345", "GREENBERG'S BAGELS", "Bagels/Pretzels", "", [["2025-03-01", "Initial", 30, null, 0, ["04L"]]]]]);
  });

  test("a restaurant not yet inspected is listed with no inspections", () => {
    const { files } = build([v({ date: "1900-01-01T00:00:00.000", type: "", action: "", code: "", score: "" })], []);
    expect(files.get("300123")!.lots["3001230045"]![0]![4]).toEqual([]);
  });

  test("a DCWP business only while licensed, never twice when it is the restaurant there", () => {
    const food = [v({ date: "2025-01-01", type: "Cycle", action: "x", code: "", score: "5", grade: "A" })];
    expect(build(food, [lic({})]).files.get("300123")!.lots["3001230045"]!.map((r) => r[0])).toEqual(["50012345"]);
    const other = lic({ uid: "BA-8-2022", name: "CORNER SMOKE SHOP LLC" });
    expect(build(food, [other]).files.get("300123")!.lots["3001230045"]!.map((r) => [r[0], r[2], r[4] === null])).toEqual([
      ["50012345", "Bagels/Pretzels", false],
      ["BA-8-2022", "Tobacco Retail Dealer", true],
    ]);
    expect(build([], [lic({ uid: "BA-7-2022", name: "OLD SHOP LLC", status: "Expired" })]).files.size).toBe(0);
  });

  test("a condo unit lists on its building's lot; a BIN places a business with no lot", () => {
    const f = foodBusinesses([v({ date: "2025-01-01", type: "Cycle", action: "x", code: "", score: "5", grade: "A", bbl: "", bin: "3012345" })]).list;
    expect(f[0]!.bin).toBe("3012345");
    expect(lotOf(f[0]!, undefined, new Map([["3012345", "3001231001"]]))).toBe("3001231001");
    expect(lotOf(f[0]!, (u) => (u === "3001231001" ? "3001237501" : undefined), new Map([["3012345", "3001231001"]]))).toBe("3001237501");
    expect(lotOf({ ...f[0]!, bin: undefined })).toBeNull();
  });
});

test("kinds: DCWP businesses by license category, on the map only, active by that category's license", () => {
  const lic = (o: Record<string, unknown>) => ({
    nbr: "1",
    status: "Active",
    created: "2024-01-01",
    expires: "2026-02-28",
    building: "10",
    street: "MAIN ST",
    boro: "BROOKLYN",
    lat: "40.68",
    lon: "-73.94",
    ...o,
  });
  const d = dcwpBusinesses(
    [
      lic({ uid: "BA-1-2022", name: "A DELI INC", cat: "Tobacco Retail Dealer" }),
      lic({ uid: "BA-1-2022", name: "A DELI INC", cat: "Electronic Cigarette Dealer", status: "Expired", nbr: "2" }),
      lic({ uid: "BA-2-2022", name: "B SMOKE LLC", cat: "Tobacco Retail Dealer", status: "Expired" }),
      lic({ uid: "BA-3-2022", name: "C NOWHERE LLC", cat: "Tobacco Retail Dealer", lat: null, lon: null }),
    ],
    [],
    [],
    new Set(),
    "2020-01-01",
  );
  const k = kindFiles(d);
  expect(k.kinds).toEqual([
    ["tobacco-retail-dealer", "Tobacco Retail Dealer", 2, 1],
    ["electronic-cigarette-dealer", "Electronic Cigarette Dealer", 1, 0],
  ]);
  expect(k.files.get("tobacco-retail-dealer")!.map((r) => [r[0], r[5]])).toEqual([
    ["BA-1-2022", 1],
    ["BA-2-2022", 0],
  ]);
});

describe("license fields the city fills with codes and placeholders (QA-202)", () => {
  test("a category without its numeric code", () => {
    expect(category("Newsstand - 024")).toBe("Newsstand");
    expect(category("Tobacco Retail Dealer")).toBe("Tobacco Retail Dealer");
    expect(category("")).toBeNull();
  });
  test("a placeholder date is no date", () => {
    expect(realDay("1900-12-31T00:00:00.000")).toBeNull();
    expect(realDay("2023-04-05T00:00:00.000")).toBe("2023-04-05");
  });
});
