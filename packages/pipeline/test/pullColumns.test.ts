import { expect, test } from "bun:test";
import { columnsChanged, queryColumns } from "../src/sources/points/pull";
import type { PointSource } from "../src/sources/points/sources";

test("a source that gains a category re-pulls: its raw files have no c column (11 sets failed, Nov 30)", () => {
  const s = {
    dataset: "x",
    parts: [{ id: "abcd-1234" }],
    date: { col: "d", kind: "date" },
    loc: { kind: "latlon", lat: "latitude", lon: "longitude" },
    cat: "job_type",
    measures: { records: "count" },
    from: 2000,
  } as unknown as PointSource;
  const want = queryColumns(s, s.parts[0]!);
  expect(want).toEqual(["c", "lat", "lon", "m", "n_records"]);
  expect(columnsChanged(want, undefined, '"lat","lon","m","n_records"')).toBe(true);
  expect(columnsChanged(want, undefined, '"lat","lon","c","m","n_records"')).toBe(false);
  expect(columnsChanged(want, ["lat", "lon", "m", "n_records"])).toBe(true);
  expect(columnsChanged(want, ["n_records", "m", "lon", "lat", "c"])).toBe(false);
  // No raw file yet: nothing to compare.
  expect(columnsChanged(want, undefined, undefined)).toBe(false);
});
