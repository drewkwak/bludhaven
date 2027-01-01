import { describe, expect, test } from "bun:test";
import { byTract } from "../src/buildings/streets";

describe("tract street lists", () => {
  test("one list per tract, rows kept in order", () => {
    const m = byTract([
      { t: "36061007600", bbl: "1008350009", a: "49 WEST 33 STREET", u: 0 },
      { t: "36061007600", bbl: "1008350015", a: "35 WEST 33 STREET", u: 170 },
      { t: "36047026900", bbl: "3018520001", a: "1 EXAMPLE STREET", u: 4 },
    ]);
    expect([...m.keys()]).toEqual(["36061007600", "36047026900"]);
    expect(m.get("36061007600")).toEqual([
      ["1008350009", "49 WEST 33 STREET", 0],
      ["1008350015", "35 WEST 33 STREET", 170],
    ]);
  });
});
