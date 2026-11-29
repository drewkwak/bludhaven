import { describe, expect, test } from "bun:test";
import { jobKind, jobsByLot, jobScale, jobWords, projectName, projectStage, signed16, type HousingRow, type JobRow } from "../src/lib/projects";

const J = (bbl: string, type: string, filed: string, st0: number | null, st1: number | null, u0: number | null, u1: number | null, desc: string | null): JobRow =>
  [bbl, "now", "B00001", type, "Approved", filed, st0, st1, u0, u1, null, desc, "1 MAIN ST"];

describe("projects", () => {
  test("job kinds from DOB NOW words and BIS codes, weighted by how much they change a building", () => {
    expect(jobKind("New Building").label).toBe("New building");
    expect(jobKind("NB").weight).toBe(5);
    expect(jobKind("ALT-CO - New Building with Existing Elements to Remain").label).toBe("Rebuild keeping parts");
    expect(jobKind("Full Demolition").label).toBe("Demolition");
    expect(jobKind("A1").label).toBe("Major alteration");
    expect(jobKind("Alteration").label).toBe("Alteration");
    expect(jobKind("A3").weight).toBeLessThan(jobKind("A2").weight);
  });

  test("scale says what changes: stories and homes", () => {
    expect(jobScale(J("1", "NB", "2025-01-01", 2, 7, 4, 26, null))).toEqual(["2 → 7 stories", "+22 homes"]);
    expect(jobScale(J("1", "NB", "2025-01-01", null, 12, null, 40, null))).toEqual(["12 stories", "40 homes"]);
    expect(jobScale(J("1", "A2", "2025-01-01", 5, 5, 10, 10, null))).toEqual([]);
    expect(jobScale(J("1", "A1", "2025-01-01", 4, 4, 8, 6, null))).toEqual(["−2 homes"]);
  });

  test("the filing's words in sentence case, cut at a word", () => {
    expect(jobWords("GUT RENOVATION OF  APARTMENT 4B")).toBe("Gut renovation of apartment 4B");
    expect(jobWords("Install new boiler")).toBe("Install new boiler");
    expect(jobWords("word ".repeat(40), 20)!.endsWith("…")).toBe(true);
    expect(jobWords(null)).toBeNull();
  });

  test("each lot is described by its weightiest job since the date, newest among equals", () => {
    const rows = [
      J("3000010001", "A3", "2026-05-01", null, null, null, null, "PLUMBING"),
      J("3000010001", "NB", "2026-02-01", null, 8, null, 30, "NEW 8 STORY BUILDING"),
      J("3000010001", "A2", "2025-12-01", null, null, null, null, "OLD"),
      J("3000010002", "A2", "2026-03-01", null, null, null, null, "NEWER"),
      J("3000010002", "A2", "2026-01-01", null, null, null, null, "OLDER"),
      J("3000010003", "NB", "2020-01-01", null, 5, null, 10, "TOO OLD"),
    ];
    const m = jobsByLot(rows, "2025-01-01");
    expect(m.get("3000010001")).toMatchObject({ jobs: 3, kind: "New building", scale: ["8 stories", "30 homes"], words: "New 8 story building" });
    expect(m.get("3000010002")).toMatchObject({ jobs: 2, words: "Newer" });
    expect(m.has("3000010003")).toBe(false);
  });

  test("housing projects go by HPD name, else address, with their stage", () => {
    const p: HousingRow = ["ESSEX CROSSING SITE 1", "115 DELANCEY STREET", "1003520001", "New Building", "5. Completed Construction", 211, 211, "2015-03-01", "2018-06-01", "MN0302", 100];
    expect(projectName(p)).toBe("ESSEX CROSSING SITE 1");
    expect(projectStage(p)).toBe("completed 2018");
    const q: HousingRow = [null, "20 MAIN STREET", null, "New Building", "3. Permitted for Construction", 40, 40, "2024-02-01", null, "BK0101", null];
    expect(projectName(q)).toBe("20 MAIN STREET");
    expect(projectStage(q)).toBe("permitted for construction, filed 2024");
    const r: HousingRow = [null, null, "1000350010", "Alteration", "3. Permitted for Construction", 1569, 1569, "2021-06-17", null, "MN0101", null];
    expect(projectName(r)).toBe("Manhattan block 35, lot 10");
  });
});

test("net units below zero come back from the cube's two's complement", () => {
  expect([0, 7, 65534, 32767, 32768].map(signed16)).toEqual([0, 7, -2, 32767, -32768]);
});
