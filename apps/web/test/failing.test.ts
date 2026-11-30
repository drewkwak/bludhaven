import { describe, expect, test } from "bun:test";
import { RESTAURANT_FIELDS } from "@bludhaven/schema";
import { day, FAIL, failing, joinPath, titleCase, toRestaurant, worstFirst } from "../src/features/place/failing";

const FIELDS = [...RESTAURANT_FIELDS];
const row = (camis: string, score: number | null, grade: string | null, failed: number, inspected = "2025-06-01") =>
  toRestaurant([camis, "JOE'S PIZZA", "12 MAIN ST", "11201", "Pizza", -73.9, 40.7, "36047000100", "BK0101", inspected, score, grade, null, null, 2, ["04L", "06C"], failed], FIELDS);

describe("failing restaurants", () => {
  test("drops a letter grade from before the latest inspection, and the C it set", () => {
    const at = (graded: string) =>
      toRestaurant(["9", "X", "1 MAIN ST", "11201", "Pizza", -73.9, 40.7, null, "BK0101", "2025-06-01", 49, "C", graded, null, 2, [], FAIL.grade_c | FAIL.score], FIELDS);
    expect(at("2023-02-01")).toMatchObject({ grade: null, failed: FAIL.score });
    expect(at("2025-06-01")).toMatchObject({ grade: "C", failed: FAIL.grade_c | FAIL.score });
  });
  test("reads a published row by its field names", () => {
    const r = row("1", 31, "C", FAIL.grade_c | FAIL.score);
    expect(r).toMatchObject({ camis: "1", score: 31, grade: "C", critical: 2, codes: ["04L", "06C"], failed: 6 });
  });

  test("keeps only failing ones, closed first, then a C, then the highest score", () => {
    const rs = [row("ok", 10, "A", 0), row("s30", 30, null, FAIL.score), row("c", 20, "C", FAIL.grade_c), row("x", 12, null, FAIL.closed), row("s40", 40, null, FAIL.score)];
    expect(failing(rs).sort(worstFirst).map((r) => r.camis)).toEqual(["x", "c", "s40", "s30"]);
  });

  test("ties on score go to the latest inspection", () => {
    const rs = [row("old", 30, null, FAIL.score, "2024-01-01"), row("new", 30, null, FAIL.score, "2025-01-01")];
    expect(rs.sort(worstFirst).map((r) => r.camis)).toEqual(["new", "old"]);
  });

  test("formats names, dates and paths", () => {
    expect(titleCase("JOE'S PIZZA & GRILL")).toBe("Joe's Pizza & Grill");
    expect(titleCase("Joe's Pizza")).toBe("Joe's Pizza");
    expect(day("2025-03-14")).toBe("Mar 14, 2025");
    expect(day(null)).toBe("");
    expect(joinPath("pub/r/nta/", "BK01.json")).toBe("pub/r/nta/BK01.json");
    expect(joinPath("pub/r/nta", "BK01.json")).toBe("pub/r/nta/BK01.json");
  });
});
