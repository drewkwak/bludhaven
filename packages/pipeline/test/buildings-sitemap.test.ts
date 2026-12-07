import { expect, test } from "bun:test";
import { monthIndex } from "@bludhaven/schema/building";
import { sitemapLines } from "../src/buildings/build";

test("each building line carries its newest record's month, never past this month", () => {
  const now = new Date("2026-12-07T12:00:00Z");
  const text = sitemapLines(
    [
      { bbl: "3044540060", last: monthIndex(2026, 10) },
      { bbl: "1009720001", last: monthIndex(2027, 2) },
      { bbl: "2000010001", last: null },
    ],
    now,
  );
  expect(text).toBe("3044540060\t2026-10-01\n1009720001\t2026-12-01\n2000010001\n");
});
