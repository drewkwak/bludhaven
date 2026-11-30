import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Duck, q } from "../src/duck";
import { assemble, deedRowsSql, PER_LOT, type DeedSqlRow } from "../src/sets/lotdeeds";

async function fixture(docs: string, lots: string, pluto: string[]) {
  const dir = await mkdtemp(join(tmpdir(), "deeds-"));
  const d = await Duck.open();
  const src = { docs: join(dir, "docs.parquet"), lots: join(dir, "lots.parquet"), pluto: join(dir, "pluto.parquet") };
  await d.run(
    `COPY (SELECT * FROM (VALUES ${docs}) t(doc, type, signed, recorded, amount, pct)) TO ${q(src.docs)} (FORMAT parquet)`,
  );
  await d.run(`COPY (SELECT * FROM (VALUES ${lots}) t(doc, bbl)) TO ${q(src.lots)} (FORMAT parquet)`);
  await d.run(
    `COPY (SELECT * FROM (VALUES ${pluto.map((b) => `('${b}')`).join(",")}) t(bbl)) TO ${q(src.pluto)} (FORMAT parquet)`,
  );
  return { d, dir, src };
}

test("a lot's sales and debt, newest first; a portfolio deed says how many lots shared its price", async () => {
  const { d, dir, src } = await fixture(
    `('A', 'DEED', '2004-03-01', '2004-03-20T00:00:00', 610000.0, '100'),
     ('B', 'MTGE', '2004-03-01', '2004-03-20T00:00:00', 480000.0, NULL),
     ('C', 'AGMT', '1900-01-01', '2021-06-02T00:00:00', 900000.0, NULL),
     ('D', 'DEED', '2023-01-05', '2023-02-01T00:00:00', 12000000.0, '50')`,
    `('A', '1000010001'), ('B', '1000010001'), ('C', '1000010001'), ('D', '1000010001'), ('D', '1000010002')`,
    ["1000010001", "1000010002"],
  );
  const f = assemble(await d.all<DeedSqlRow>(deedRowsSql(src, "2026-11-30")));
  d.close();
  await rm(dir, { recursive: true });
  expect(f.get("1000010001")).toEqual({
    sales: [
      ["2023-01-05", 12000000, 2, 50],
      ["2004-03-01", 610000, 1, null],
    ],
    n_sales: 2,
    // A signing date decades before recording is a typo: the recording day is used.
    debt: [
      ["2021-06-02", 900000, "agreement", 1],
      ["2004-03-01", 480000, "mortgage", 1],
    ],
    n_debt: 2,
  });
  expect(f.get("1000010002")?.sales?.[0]).toEqual(["2023-01-05", 12000000, 2, 50]);
});

test("only the newest few documents are listed, with the full count", async () => {
  const docs = Array.from(
    { length: PER_LOT + 4 },
    (_, i) => `('M${i}', 'MTGE', NULL, '${2005 + i}-01-01T00:00:00', ${1000 * (i + 1)}.0, NULL)`,
  );
  const { d, dir, src } = await fixture(docs.join(","), docs.map((_, i) => `('M${i}', '2000010001')`).join(","), [
    "2000010001",
  ]);
  const f = assemble(await d.all<DeedSqlRow>(deedRowsSql(src, "2026-11-30")));
  d.close();
  await rm(dir, { recursive: true });
  const l = f.get("2000010001")!;
  expect(l.n_debt).toBe(PER_LOT + 4);
  expect(l.debt).toHaveLength(PER_LOT);
  expect(l.debt![0]![0]).toBe(`${2005 + PER_LOT + 3}-01-01`);
});

test("condo unit deeds fold into the building's one billing lot as a summary", async () => {
  // Block 1000020 has one billing lot (7501); units 1001-1004 aren't in PLUTO.
  const { d, dir, src } = await fixture(
    `('U1', 'DEED', '2025-05-01', '2025-05-10T00:00:00', 900000.0, NULL),
     ('U2', 'DEED', '2025-07-01', '2025-07-10T00:00:00', 1100000.0, NULL),
     ('U3', 'DEED', '2026-01-01', '2026-01-10T00:00:00', 1000000.0, NULL),
     ('U4', 'DEED', '2010-01-01', '2010-01-10T00:00:00', 10.0, NULL),
     ('U5', 'MTGE', '2026-01-01', '2026-01-10T00:00:00', 800000.0, NULL)`,
    `('U1', '1000021001'), ('U2', '1000021002'), ('U3', '1000021003'), ('U4', '1000021004'), ('U5', '1000021003')`,
    ["1000027501"],
  );
  const f = assemble(await d.all<DeedSqlRow>(deedRowsSql(src, "2026-11-30")));
  d.close();
  await rm(dir, { recursive: true });
  expect([...f.keys()]).toEqual(["1000027501"]);
  expect(f.get("1000027501")).toEqual({ units: { sold: 4, last: "2026-01-01", median_2y: 1000000, n_2y: 3 } });
});
