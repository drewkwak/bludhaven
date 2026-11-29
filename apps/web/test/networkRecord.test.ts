import { describe, expect, test } from "bun:test";
import { landlordSub, networkRecordText } from "../src/features/dossier/networkRecord";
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
  test("names the size and the worst building", () => {
    expect(landlordSub(net, "3000000002", addr)).toBe("151 buildings and 1,520 homes under 100 owner names. Its worst: 965 Willoughby Avenue, 48 HPD violations in 3 years for 63 homes.");
  });
  test("says so when this is the worst building", () => {
    expect(landlordSub(net, "3000000001", addr)).toContain("This is its worst building: 48 HPD violations");
  });
  test("without the index it gives the size alone", () => {
    expect(landlordSub({ n: 2, units: 20, orgs: 1 }, "3000000002", addr)).toBe("2 buildings and 20 homes.");
  });
});
