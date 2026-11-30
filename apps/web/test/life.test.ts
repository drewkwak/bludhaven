import { describe, expect, test } from "bun:test";
import { bigUsd, lifeOf, moreLoans, type LotDeeds } from "../src/features/dossier/life";
import type { Lot } from "@bludhaven/schema/building";

// The Empire State Building's lot, cut down to what the timeline reads.
const lot = { u: 0, y: 1931, e: {} } as unknown as Lot;
const texts = (d: LotDeeds | null, extra: Partial<Parameters<typeof lifeOf>[1]> = {}, l: Lot = lot) =>
  lifeOf(l, { landmark: { style: "Art Deco" }, ...extra }, d, false, 2026).map(
    (e) => `${e.y}${e.m ? `-${e.m}` : ""} ${e.text}`,
  );

describe("life of the building", () => {
  test("money reads in words", () => {
    expect(bigUsd(3_150_000_000)).toBe("$3.15 billion");
    expect(bigUsd(31_000_000)).toBe("$31 million");
    expect(bigUsd(660_000)).toBe("$660,000");
  });
  test("deeds: recorded for, never sold for; nominal prices are transfers; several lots and part shares say so", () => {
    const t = texts({
      sales: [
        ["2020-01-10", 500, 1, null],
        ["2013-10-07", 111_045_119, 1, null],
        ["2010-05-01", 40_000_000, 3, null],
        ["2008-02-01", 9_000_000, 1, 50],
      ],
    });
    expect(t).toEqual([
      "1931 Built, in the Art Deco style.",
      "2008-2 A deed was recorded for $9 million for half of the property.",
      "2010-5 A deed was recorded for $40 million, together with 2 other properties.",
      "2013-10 A deed was recorded for $111 million.",
      "2020-1 A deed changed hands with no real price, a transfer rather than a sale.",
    ]);
    expect(t.join(" ")).not.toContain("sold for");
  });
  test("loans: an agreement stands for its day's mortgages, mortgages on a day add up, repeats count once, newest four", () => {
    const d: LotDeeds = {
      debt: [
        ["2025-11-26", 3_150_000_000, "agreement", 2],
        ["2025-11-26", 167_000_000, "mortgage", 2],
        ["2018-10-17", 1_890_000, "agreement", 1],
        ["2018-10-17", 1_890_000, "agreement", 1],
        ["2015-12-18", 143_000_000, "mortgage", 1],
        ["2015-12-18", 2_700_000_000, "mortgage", 1],
        ["2012-01-01", 5_000_000, "mortgage", 1],
        ["2010-01-01", 4_000_000, "mortgage", 1],
      ],
      n_debt: 11,
    };
    expect(texts(d).slice(1)).toEqual([
      "2012-1 The owner borrowed $5 million against the building.",
      "2015-12 The owner borrowed $2.84 billion against the building.",
      "2018-10 The owner refinanced, leaving $1.89 million owed.",
      "2025-11 The owner refinanced, together with 1 other property, leaving $3.15 billion owed.",
    ]);
    expect(moreLoans(d)).toBe(11);
    expect(moreLoans({ debt: d.debt!.slice(0, 2) })).toBeNull();
  });
  test("tax breaks: began, and ends ahead while running; city programs dated and marked", () => {
    const e = lifeOf(
      lot,
      { taxbreak: { programs: [["J51", "5114", "J-51", 2001, 2028, 40]] }, aep: { start: "2021-03-04" } },
      null,
      true,
      2026,
    );
    expect(e.map((x) => x.text)).toEqual([
      "Built.",
      "J-51 tax break began, tied to 40 homes.",
      "Hurricane Sandy's storm surge reached this lot.",
      "Put in the city's program for the worst-kept buildings.",
      "J-51 tax break ends.",
    ]);
    expect(e.at(-1)!.ahead).toBe(true);
    expect(e.find((x) => x.text.startsWith("Put in"))!.tone).toBe("worse");
  });
  test("Sandy on part of a campus says so (QA-207)", () => {
    expect(lifeOf(lot, null, null, "part", 2026).map((e) => e.text)).toContain(
      "Hurricane Sandy's storm surge reached some of the buildings here.",
    );
  });
  test("one apartment's vacate order stays out of a big complex's timeline", () => {
    const orders: [string, string, string, number, string | null][] = [
      ["2026-01-05", "Partial", "Fire damage", 1, null],
    ];
    expect(texts(null, { vacate: { orders } }, { ...lot, u: 8764 } as Lot).join(" ")).not.toContain("vacate");
    expect(texts(null, { vacate: { orders } }, { ...lot, u: 12 } as Lot)).toContain(
      "2026-1 An order to vacate after fire damage.",
    );
  });
});
