import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ARCHIVE, diffRows, pageQuery, pickColumns } from "../src/archive/archive";
import { Duck } from "../src/duck";

test("columns that can name a person are never pulled; street names and dates stay", () => {
  const ecb = [
    "ecb_violation_number",
    "respondent_name",
    "respondent_house_number",
    "respondent_city",
    "issue_date",
    "street_name",
    ":@computed_region_x",
  ];
  expect(pickColumns(ecb, { rowKey: ["ecb_violation_number"] })).toEqual([
    "ecb_violation_number",
    "issue_date",
    "street_name",
  ]);
  const contacts = [
    "registrationcontactid",
    "type",
    "corporationname",
    "firstname",
    "middleinitial",
    "lastname",
    "businesszip",
  ];
  expect(
    pickColumns(
      contacts,
      ARCHIVE.find((s) => s.key === "hpd-owners")!,
    ),
  ).toEqual(["registrationcontactid", "type", "corporationname", "businesszip"]);
  expect(pickColumns(["registrationid", "lastregistrationdate", "streetname"], { rowKey: ["registrationid"] })).toEqual(
    ["registrationid", "lastregistrationdate", "streetname"],
  );
  expect(() => pickColumns(["x"], { rowKey: ["violationid"] })).toThrow();
});

test("a registration's corporate owner is kept only when it reads as an organization", () => {
  const clean = ARCHIVE.find((s) => s.key === "hpd-owners")!.clean!;
  expect(clean("corporationname", "123 MAIN ST LLC")).toBe("123 MAIN ST LLC");
  expect(clean("corporationname", "JOHN SMITH")).toBeNull();
});

test("a cursor pull starts from the open records, then follows :updated_at by :id", () => {
  const s = ARCHIVE.find((x) => x.key === "311-housing")!;
  const first = pageQuery(s, ["unique_key"], {}, null, 10);
  expect(first.$where).toBe("(agency in('HPD','DOB')) AND (status != 'Closed')");
  const later = pageQuery(s, ["unique_key"], { watermark: "2026-11-30T02:37:00.000Z" }, "row-abc", 10);
  expect(later.$where).toBe(
    "(agency in('HPD','DOB')) AND (:updated_at > '2026-11-30T02:37:00.000Z') AND (:id > 'row-abc')",
  );
  expect(later.$select).toBe(":id, :updated_at, unique_key");
  const snap = pageQuery(
    ARCHIVE.find((x) => x.key === "hpd-registrations")!,
    ["registrationid"],
    {},
    null,
    10,
  );
  expect(snap.$where).toBeUndefined();
});

test("only rows whose content changed are kept; a snapshot also records what disappeared", async () => {
  const dir = await mkdtemp(join(tmpdir(), "archive-"));
  const d = await Duck.open();
  const row = (id: string, status: string, at = "2026-11-29T00:00:00.000Z") =>
    JSON.stringify({ _id: `row-${id}`, _updated_at: at, violationid: id, status });
  const cols = ["violationid", "status"];
  const day = async (n: number, rows: string[], snapshot: boolean, hashFile: string | null) => {
    await Bun.write(join(dir, `r${n}.ndjson`), rows.join("\n") + "\n");
    return diffRows(d, {
      rowsFile: join(dir, `r${n}.ndjson`),
      hashFile,
      outFile: join(dir, `out${n}.parquet`),
      newHashFile: join(dir, `h${n}.parquet`),
      cols,
      rowKey: ["violationid"],
      date: `2026-11-${20 + n}`,
      snapshot,
    });
  };
  expect((await day(1, [row("1", "Open"), row("2", "Open")], false, null)).rows).toBe(2);
  // A restamp of row 1 with the same content costs nothing; row 2 closing is kept.
  const r2 = await day(
    2,
    [row("1", "Open", "2026-11-30T00:00:00.000Z"), row("2", "Close")],
    false,
    join(dir, "h1.parquet"),
  );
  expect(r2.rows).toBe(1);
  expect(r2.newest).toBe("2026-11-30T00:00:00.000Z");
  const kept = await d.all<{ violationid: string; status: string }>(
    `SELECT violationid, status FROM read_parquet('${join(dir, "out2.parquet")}')`,
  );
  expect(kept).toEqual([{ violationid: "2", status: "Close" }]);
  // The hash table still knows row 1.
  expect((await day(3, [row("1", "Open")], false, join(dir, "h2.parquet"))).rows).toBe(0);
  // A snapshot without row 2 records it as removed.
  const r4 = await day(4, [row("1", "Open")], true, join(dir, "h2.parquet"));
  expect(r4.rows).toBe(1);
  const gone = await d.all<{ _key: string; _removed: boolean }>(
    `SELECT _key, _removed FROM read_parquet('${join(dir, "out4.parquet")}')`,
  );
  expect(gone).toEqual([{ _key: "2", _removed: true }]);
  d.close();
  await rm(dir, { recursive: true, force: true });
});

test("ACRIS starts from its recent loads, not 17 million documents", () => {
  for (const k of ["acris-master", "acris-legals"])
    expect(ARCHIVE.find((s) => s.key === k)!.baseline).toMatch(/^:updated_at > '\d{4}-\d{2}-\d{2}'$/);
});
