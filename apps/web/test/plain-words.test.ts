// No city jargon left unexplained on the home report (plain-language pass, Nov 30): each agency,
// program and tax break says what it is in words where it appears.
import { describe, expect, test } from "bun:test";
import { statusCandidates } from "../src/features/dossier/headlines";
import { lifeOf } from "../src/features/dossier/life";
import { monthIndex, type Lot } from "@bludhaven/schema/building";

const END = monthIndex(2026, 11);
const lot = {
  a: "1 EXAMPLE PLACE",
  z: "10009",
  t: null,
  u: 120,
  ut: 120,
  y: 1952,
  f: 6,
  c: "C1",
  lu: "2",
  e: {},
} as unknown as Lot;
const status = {
  aep: { start: "2025-03-01", status: "Active" },
  heat: { start: "2025-01-15", status: "Active" },
  ucp: { issued: "2025-06-01", status: "Open" },
  conh: { added: "2024-04-01" },
  vacate: { open: 1, open_units: 4, total: 1, orders: [["2026-05-01", "Partial", "Fire", 4, null]] },
  taxbreak: { year: 2026, ends: 2027, programs: [["J-51", "1920", "J51", 2012, 2027, 1]] },
};

describe("plain words", () => {
  const hs = statusCandidates(status as never, END, 120);
  test("every headline that names HPD says it is the city's housing agency", () => {
    const named = hs.filter((h) => /\bHPD\b/.test(h.title + h.body));
    expect(named.length).toBeGreaterThan(0);
    for (const h of named) expect(h.title + h.body).toContain("housing agency");
  });
  test("a tax break says what it is for", () => {
    expect(hs.find((h) => h.key.startsWith("taxbreak"))!.body).toContain(
      "J-51 is a city property tax cut for renovating",
    );
  });
  test("a vacate order says why the city empties homes", () => {
    expect(hs.find((h) => h.key === "vacate")!.body).toContain("unsafe to live in");
  });
  test("the timeline names a tax break by what it is for, not the roll's code", () => {
    const st = {
      taxbreak: { year: 2026, ends: 2035, programs: [["421-a", "5113", "421A 15 YR NO CAP", 2020, 2035, 1]] },
    };
    const texts = lifeOf(lot, st as never, null, false, 2026).map((e) => e.text);
    expect(texts).toContain("421-a tax break (for building new apartments) began, tied to 1 home.");
    expect(texts.join(" ")).not.toContain("NO CAP");
  });
});
