import { expect, test } from "bun:test";
import { Duck } from "../src/duck";
import { capFloods, floodLine } from "../src/cubes/points/build";
import type { PointSource } from "../src/sources/points/sources";

test("the flood line is 5x the 99.9th percentile spot, never under 1,000", () => {
  expect(floodLine(673)).toBe(3365);
  expect(floodLine(100)).toBe(1000);
});

test("a flooded spot counts in its places up to the line; the rest stays in the city total, unplaced", async () => {
  const d = await Duck.open();
  // 2,000 ordinary spots with 10 a year, and one address with 124,240.
  await d.run(`CREATE TEMP TABLE ev AS
    SELECT 40.7 + i / 10000.0 lat, -73.9 lon, NULL zip0, 'Noise' c, 2025 y, NULL mo, 10.0 n_requests, '1' tract, 'BX' nta, '10466' zip FROM range(0, 2000) t(i)
    UNION ALL SELECT 40.892, -73.86, NULL, 'Noise', 2025, NULL, 124240.0, '420', 'BX44', '10466'`);
  const s = {
    dataset: "311x",
    loc: { kind: "latlon" },
    date: { col: "created_date", kind: "date" },
  } as unknown as PointSource;
  const cells = await capFloods(d, s, ["requests"], "requests", false);
  expect(cells).toEqual([{ lat: 40.892, lon: -73.86, year: 2025, count: 124240, counted: 1000, tract: "420", nta: "BX44", zip: "10466" }]);
  const t = await d.one<{
    city: number;
    placed: number;
    tract420: number;
  }>(`SELECT sum(n_requests)::DOUBLE city, sum(n_requests) FILTER (WHERE tract IS NOT NULL)::DOUBLE placed,
    sum(n_requests) FILTER (WHERE tract = '420')::DOUBLE tract420 FROM ev`);
  expect(t!.city).toBeCloseTo(144240, 6);
  expect(t!.placed).toBeCloseTo(21000, 6);
  expect(t!.tract420).toBeCloseTo(1000, 6);
  d.close();
});

test("lot-located sources are never capped", async () => {
  const d = await Duck.open();
  await d.run(
    `CREATE TEMP TABLE ev AS SELECT 40.7 lat, -73.9 lon, 2025 y, 50000.0 n_violations, '1' tract, 'x' nta, 'z' zip`,
  );
  const s = { dataset: "hpd", loc: { kind: "bbl" }, date: { col: "d", kind: "date" } } as unknown as PointSource;
  expect(await capFloods(d, s, ["violations"], "violations", false)).toEqual([]);
  d.close();
});

test("every measure of a flooded spot is capped by the same share", async () => {
  const d = await Duck.open();
  await d.run(`CREATE TEMP TABLE ev AS
    SELECT 40.7 + i / 10000.0 lat, -73.9 lon, 'NB' c, 2025 y, 10.0 n_records, 5.0 n_net_units, 5.0 n_units_added, '1' tract, 'BX' nta, '10466' zip FROM range(0, 2000) t(i)
    UNION ALL SELECT 40.892, -73.86, 'NB', 2025, 50000.0, -20000.0, 30000.0, '420', 'BX44', '10466'`);
  const s = { dataset: "housing", loc: { kind: "latlon" }, date: { col: "d", kind: "date" } } as unknown as PointSource;
  const cells = await capFloods(d, s, ["records", "net_units", "units_added"], "records", false);
  expect(cells).toHaveLength(1);
  const t = await d.one<{ n: number; net: number }>(
    `SELECT sum(n_records) FILTER (WHERE tract = '420')::DOUBLE n, sum(n_net_units) FILTER (WHERE tract = '420')::DOUBLE net FROM ev`,
  );
  expect(t!.n).toBeCloseTo(1000, 6);
  expect(t!.net).toBeCloseTo(-400, 6);
  d.close();
});

test("a source's own line caps station-house spots the percentile rule would miss (arrests)", async () => {
  const d = await Duck.open();
  // 2,000 street spots with 5 arrests, and 5 station houses with 1,500 each: the 99.9th percentile is a station.
  await d.run(`CREATE TEMP TABLE ev AS
    SELECT 40.7 + i / 10000.0 lat, -73.9 lon, NULL zip0, 'F' c, 2025 y, NULL mo, 5.0 n_arrests, '1' tract, 'BX' nta, '10466' zip FROM range(0, 2000) t(i)
    UNION ALL SELECT 40.8 + i / 1000.0, -73.92, NULL, 'F', 2025, NULL, 1500.0, '221', 'BX', '10451' FROM range(0, 5) t(i)`);
  const s = { dataset: "arrests", loc: { kind: "latlon" }, date: { col: "arrest_date", kind: "date" }, floodLine: 300 } as unknown as PointSource;
  const cells = await capFloods(d, s, ["arrests"], "arrests", false);
  expect(cells.length).toBe(5);
  expect(cells[0]!.counted).toBe(300);
  const t = await d.one<{ city: number; t221: number }>(
    `SELECT sum(n_arrests)::DOUBLE city, sum(n_arrests) FILTER (WHERE tract = '221')::DOUBLE t221 FROM ev`,
  );
  expect(t!.city).toBeCloseTo(17500, 6);
  expect(t!.t221).toBeCloseTo(1500, 6);
  d.close();
});

test("arrests carry their own flood line (station houses, spot-check Nov 30)", async () => {
  const { POINT_SOURCES } = await import("../src/sources/points/sources");
  expect(POINT_SOURCES.find((s) => s.dataset === "arrests")?.floodLine).toBe(300);
});
