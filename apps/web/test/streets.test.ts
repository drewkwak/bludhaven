import { describe, expect, test } from "bun:test";
import { prettyStreet, splitAddress, streetRows } from "../src/features/dossier/streets";

describe("tract street directory", () => {
  test("splits the house number from the street", () => {
    expect(splitAddress("49 WEST 33 STREET")).toEqual(["49", "WEST 33 STREET"]);
    expect(splitAddress("37-12  90 STREET")).toEqual(["37-12", "90 STREET"]);
    expect(splitAddress("12A BEDFORD AVENUE")).toEqual(["12A", "BEDFORD AVENUE"]);
    expect(splitAddress("CENTRAL PARK")).toEqual(["", "CENTRAL PARK"]);
  });

  test("writes the street as the page does", () => {
    expect(prettyStreet("WEST 33 STREET")).toBe("West 33rd Street");
    expect(prettyStreet("5 AVENUE")).toBe("5th Avenue");
    expect(prettyStreet("ST MARKS PLACE")).toBe("Saint Marks Place");
  });

  test("groups by street in house-number order", () => {
    const rows = streetRows({
      v: 1,
      lots: [
        ["1008350015", "35 WEST 33 STREET", 170],
        ["1008350009", "49 WEST 33 STREET", 0],
        ["1008350041", "350 5 AVENUE", 0],
        ["1008350011", "9 WEST 33 STREET", 0],
        ["4000010001", "37-10 90 STREET", 4],
        ["4000010002", "37-02 90 STREET", 4],
        ["1000000001", "CENTRAL PARK", 0],
      ],
    });
    expect(rows).toEqual([
      ["5th Avenue", [["1008350041", "350"]]],
      [
        "90th Street",
        [
          ["4000010002", "37-02"],
          ["4000010001", "37-10"],
        ],
      ],
      ["Central Park", [["1000000001", ""]]],
      [
        "West 33rd Street",
        [
          ["1008350011", "9"],
          ["1008350015", "35"],
          ["1008350009", "49"],
        ],
      ],
    ]);
  });
});

describe("tract street directory, spelled streets", () => {
  test("a spelled-out ordinal joins its numbered street", () => {
    expect(prettyStreet("FIFTH AVENUE")).toBe("5th Avenue");
    expect(prettyStreet("WEST FIRST STREET")).toBe("West 1st Street");
    expect(prettyStreet("FIRST CENTRAL BAPTIST")).toBe("First Central Baptist");
  });
});
