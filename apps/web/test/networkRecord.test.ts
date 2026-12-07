import { describe, expect, test } from "bun:test";
import { buildingLine, landlordSub, networkRecordText, portfolioVerdict } from "../src/features/dossier/networkRecord";
import type { NetworkRecord } from "../src/features/dossier/types";

const m = (y: number, mo: number) => (y - 2000) * 12 + mo - 1;
const base: NetworkRecord = {
  from: m(2023, 12),
  to: m(2026, 11),
  homes: 1200,
  lots: 42,
  violations: 3210,
  per100: 267.5,
  ranked: true,
  minHomes: 50,
  pct: 81,
  median: 40,
  complaints: 900,
};

describe("networkRecordText", () => {
  test("a ranked network says how many others, how many violations and how it compares", () => {
    expect(networkRecordText(base)).toBe(
      "Across this building and its 41 others, HPD issued 3,210 housing-code violations from Dec 2023 to Nov 2026: 268 for every 100 homes, a higher rate than 81% of landlords with 50 or more homes.",
    );
  });
  test("a low rate is said as lower than most", () => {
    expect(networkRecordText({ ...base, pct: 10, per100: 4.25 })).toContain(
      ": 4.3 for every 100 homes, a lower rate than 90% of landlords",
    );
  });
  test("a small network gets no comparison, and none at all reads plainly", () => {
    expect(networkRecordText({ ...base, ranked: false, pct: null, lots: 2, violations: 1, homes: 20, per100: 5 })).toBe(
      "Across this building and its 1 other, HPD issued 1 housing-code violation from Dec 2023 to Nov 2026: 5 for every 100 homes.",
    );
    expect(networkRecordText({ ...base, violations: 0 })).toBe(
      "Across this building and its 41 others, HPD issued no housing-code violations from Dec 2023 to Nov 2026.",
    );
  });
});

describe("landlordSub", () => {
  const addr = (a: string | null) => a ?? "a lot";
  const net = { n: 151, units: 1520, orgs: 100, record: { ...base, worst: { bbl: "3000000001", address: "965 Willoughby Avenue", homes: 63, violations: 48 } } };
  test("answers whether the landlord is bad first, then the size and the worst building", () => {
    expect(landlordSub(net, "3000000002", addr)).toBe(
      "Worse than most landlords: 268 housing-code violations for every 100 homes in 3 years. 151 buildings and 1,520 homes under 100 owner names. Its worst per home: 965 Willoughby Avenue, 48 HPD violations in 3 years for 63 homes.",
    );
  });
  test("this building's own count over the same months sits beside the worst one (35 Hope St, Dec 7)", () => {
    expect(landlordSub(net, "3000000002", addr, { violations: 3, homes: 29 })).toEndWith("This one: 3 in the same 3 years for 29 homes.");
    expect(landlordSub(net, "3000000001", addr, { violations: 48, homes: 63 })).not.toContain("This one");
  });
  test("a landlord too small to rank gets no verdict", () => {
    expect(landlordSub({ ...net, record: { ...net.record, ranked: false } }, "3000000002", addr)).toStartWith("151 buildings");
  });
  test("says so when this is the worst building", () => {
    expect(landlordSub(net, "3000000001", addr)).toContain("This is its worst building: 48 HPD violations");
  });
  test("without the index it gives the size alone", () => {
    expect(landlordSub({ n: 2, units: 20, orgs: 1 }, "3000000002", addr)).toBe("2 buildings and 20 homes.");
  });
});

describe("portfolioVerdict", () => {
  test("a high rate leads with a plain verdict, then the numbers", () => {
    const v = portfolioVerdict(base, 42);
    expect(v.head).toBe("Worse than most landlords");
    expect(v.bad).toBe(true);
    expect(v.body).toBe(
      "HPD issued 3,210 housing-code violations across its 42 buildings from Dec 2023 to Nov 2026: 268 for every 100 homes. That rate is higher than 81% of landlords with 50 or more homes.",
    );
  });
  test("a low rate reads as better than most", () => {
    const v = portfolioVerdict({ ...base, pct: 10 }, 42);
    expect(v.head).toBe("Better than most landlords");
    expect(v.bad).toBe(false);
    expect(v.body).toEndWith("That rate is lower than 90% of landlords with 50 or more homes.");
  });
  test("at either end it says the highest or the lowest, with thousands grouped", () => {
    expect(portfolioVerdict({ ...base, pct: 100, per100: 3036.4 }, 14).body).toEndWith(
      ": 3,036 for every 100 homes. That is the highest rate of any landlord with 50 or more homes.",
    );
    expect(portfolioVerdict({ ...base, pct: 0 }, 42).body).toEndWith("That is the lowest rate of any landlord with 50 or more homes.");
    expect(networkRecordText({ ...base, pct: 100 })).toEndWith("That is the highest rate of any landlord with 50 or more homes.");
  });
  test("the middle is said as a little worse or better, never alarming", () => {
    expect(portfolioVerdict({ ...base, pct: 60 }, 42).head).toBe("A little worse than average");
    expect(portfolioVerdict({ ...base, pct: 40 }, 42).head).toBe("A little better than average");
  });
  test("an unranked landlord gets no verdict word, and none means none", () => {
    expect(portfolioVerdict({ ...base, ranked: false }, 3).head).toBe("Its housing-code record");
    expect(portfolioVerdict({ ...base, violations: 0 }, 1)).toEqual({
      head: "No housing-code violations",
      body: "HPD issued no housing-code violations from Dec 2023 to Nov 2026.",
      bad: false,
    });
  });
});

describe("buildingLine", () => {
  test("a building's violations against the typical landlord's rate", () => {
    expect(buildingLine(48, 63, 20)).toEqual({ text: "48 violations in 3 years · 3.8× the typical rate", tone: "bad", rate: (48 / 63) * 100 });
    expect(buildingLine(10, 50, 20).text).toBe("10 violations in 3 years · about the typical rate");
    expect(buildingLine(2, 100, 20)).toMatchObject({ text: "2 violations in 3 years · below the typical rate", tone: "good" });
  });
  test("none is good news, and a small lot gets no rate", () => {
    expect(buildingLine(0, 40, 20)).toEqual({ text: "No violations in 3 years", tone: "good", rate: 0 });
    expect(buildingLine(1, 2, 20)).toEqual({ text: "1 violation in 3 years", tone: null, rate: null });
  });
});
