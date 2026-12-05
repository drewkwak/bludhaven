import { describe, expect, test } from "bun:test";
import type { LotBusiness } from "@bludhaven/schema/businesses";
import { onLot } from "../src/features/business/onLot";

const CITED = "Violations were cited in the following area(s).";
const CLOSED = "Establishment Closed by DOHMH. Violations were cited in the following area(s).";
const actions = [CITED, CLOSED];

describe("businesses on a lot", () => {
  test("a graded restaurant: its letter and the serious findings its page lists", () => {
    const rows: LotBusiness[] = [
      [
        "1",
        "OVAL'S BAGELS",
        "Bagels/Pretzels",
        "A",
        [
          ["2025-10-06", "", 9, "A", 0, []],
          ["2025-09-02", "Initial", 31, null, 0, ["04L"]],
        ],
      ],
    ];
    expect(onLot(rows, actions)[0]).toMatchObject({
      food: true,
      grade: "A",
      closed: null,
      serious: 0,
      uninspected: false,
    });
    const mice: LotBusiness = ["2", "X", "", "B", [["2025-10-06", "", 20, "B", 0, ["04L"]]]];
    expect(onLot([mice], actions)[0]).toMatchObject({ grade: "B", serious: 1 });
  });

  test("a closure not yet followed by a reopening is said with its date", () => {
    const rows: LotBusiness[] = [["3", "DUMPLINGS", "Chinese", "X", [["2025-11-03", "Initial", 48, null, 1, ["04L"]]]]];
    expect(onLot(rows, actions)[0]).toMatchObject({ closed: "2025-11-03", grade: null });
  });

  test("not yet inspected, and a DCWP business with no grade", () => {
    const rows: LotBusiness[] = [
      ["4", "NEW PLACE", "Pizza", "", []],
      ["BA-1-2024", "CORNER SMOKE SHOP LLC", "Tobacco Retail Dealer", "", null],
    ];
    expect(onLot(rows, actions)).toEqual([
      {
        id: "4",
        name: "NEW PLACE",
        what: "Pizza",
        food: true,
        grade: null,
        closed: null,
        serious: 0,
        uninspected: true,
      },
      {
        id: "BA-1-2024",
        name: "CORNER SMOKE SHOP LLC",
        what: "Tobacco Retail Dealer",
        food: false,
        grade: null,
        closed: null,
        serious: 0,
        uninspected: false,
      },
    ]);
  });
});
