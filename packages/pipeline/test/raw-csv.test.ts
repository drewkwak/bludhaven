import { expect, test } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Duck } from "../src/duck";
import { rawCsv } from "../src/cubes/points/build";

test("a literal NULL coordinate reads as null inside CREATE TABLE AS", async () => {
  const dir = await mkdtemp(join(tmpdir(), "rawcsv-"));
  const f = join(dir, "snapshot.csv");
  await writeFile(
    f,
    [
      "lat,lon,c,n_records",
      ...Array.from({ length: 3000 }, () => "40.7,-73.9,Elementary,1"),
      '"NULL","NULL","K-12 all grades","1"',
    ].join("\n") + "\n",
  );
  const d = await Duck.open();
  await d.run(
    `CREATE TEMP TABLE t AS SELECT TRY_CAST(r.lat AS DOUBLE) lat, TRY_CAST(r.lon AS DOUBLE) lon, r.c FROM ${rawCsv([f])} r`,
  );
  const r = await d.one<{ n: number; ok: number }>("SELECT count(*)::INT n, count(lat)::INT ok FROM t");
  expect(r).toEqual({ n: 3001, ok: 3000 });
});
