import { describe, expect, test } from "bun:test";
import { Duck } from "../src/duck";
import { NO_OWNER, sqlNoOwner } from "../src/owners/placeholder";

const placeholders = [
  "NAME NOT ON FILE",
  "NOT ON FILE",
  "OWNER NAME UNAVAILABLE",
  "UNAVAILABLE OWNER",
  "UNKNOWN OWNER",
  "OWNER UNKNOWN",
  "UNKNOWN",
  "N/A",
  "NONE",
  "",
  "  ",
];
const owners = [
  "FILE STREET REALTY LLC",
  "UNKNOWN STUDIOS INC",
  "NONESUCH HOLDINGS LLC",
  "NEW YORK CITY HOUSING AUTHORITY",
  "ON FILE LLC",
];

describe("owner placeholders", () => {
  test("DOF's no-owner placeholders are not owners, in any wording", () => {
    for (const p of placeholders) expect(NO_OWNER.test(p)).toBe(true);
  });
  test("real names that share a word are kept", () => {
    for (const o of owners) expect(NO_OWNER.test(o)).toBe(false);
  });
  test("DuckDB reads the pattern the same way", async () => {
    const d = await Duck.open();
    const all = [...placeholders, ...owners];
    const rows = await d.all<{ o: string; no: boolean }>(
      `SELECT o, ${sqlNoOwner("o")} no FROM (VALUES ${all.map((o) => `('${o}')`).join(",")}) t(o)`,
    );
    for (const r of rows) expect(r.no).toBe(placeholders.includes(r.o));
    d.close();
  });
});
