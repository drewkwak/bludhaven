import { describe, expect, test } from "bun:test";
import { bulletOf, distinctLines } from "../src/lib/subway";

describe("route bullets (ADR 0033)", () => {
  test("each line takes its group's color", () => {
    expect(bulletOf("C").group).toBe("ace");
    expect(bulletOf("M").group).toBe("bdfm");
    expect(bulletOf("W").group).toBe("nqrw");
    expect(bulletOf("3").group).toBe("one");
    expect(bulletOf("Z").group).toBe("jz");
    expect(bulletOf("L").group).toBe("l");
  });
  test("express runs are diamonds with the line's own number", () => {
    expect(bulletOf("6X")).toEqual({ group: "four", text: "6", express: true, name: "6 train, express" });
    expect(bulletOf("7X").express).toBe(true);
    expect(bulletOf("FX").text).toBe("F");
    expect(bulletOf("6").express).toBe(false);
  });
  test("shuttles read S, Staten Island reads SIR", () => {
    for (const r of ["GS", "FS", "H"]) expect(bulletOf(r)).toMatchObject({ group: "s", text: "S" });
    expect(bulletOf("SI")).toMatchObject({ group: "sir", text: "SIR", name: "Staten Island Railway" });
  });
  test("one bullet per line, express folded in", () => {
    expect(distinctLines(["6", "6X", "4", "", "SI"])).toEqual(["6", "4", "SIR"]);
  });
});
