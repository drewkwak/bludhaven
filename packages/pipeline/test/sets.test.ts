import { expect, test } from "bun:test";
import { blockZcta, parseAcsTable, rollUp, sumEst, sumJobs } from "../src/sets/acs";
import { FAIL, failFlags, recentClosures, worstFirst } from "../src/sets/restaurants";

const B25002 = [
  "GEO_ID|B25002_E001|B25002_M001|B25002_E002|B25002_M002|B25002_E003|B25002_M003",
  "0100000US|143775355|10234|129227496|209365|14547859|200366",
  "0500000US36061|920000|1200|850000|2000|70000|1500",
  "0500000US36001|1|1|1|1|1|1",
  "1400000US36061000100|10|5|0|-222222222|10|5",
  "1400000US36061000201|900|120|850|110|50|30",
  "1400000US36001000100|5|5|5|5|5|5",
  "860Z200US10001|15000|400|13000|380|2000|250",
  "860Z200US12203|1|1|1|1|1|1",
].join("\n");

test("ACS rows keep NYC tracts, chosen ZCTAs and counties; annotations become null", () => {
  const m = parseAcsTable(B25002, "B25002", [1, 3], (z) => z === "10001");
  expect([...m.keys()].sort()).toEqual(["county:36061", "tract:36061000100", "tract:36061000201", "zip:10001"]);
  expect(m.get("tract:36061000201")).toEqual([[900, 120], [50, 30]]);
  const two = parseAcsTable(B25002, "B25002", [2], () => false);
  expect(two.get("tract:36061000100")).toEqual([[0, null]]);
});

test("sums add estimates and root-sum-square the margins", () => {
  expect(sumEst([[300, 30], [400, 40]])).toEqual([700, 50]);
  expect(sumEst([[300, 30], [null, null]])).toEqual([null, null]);
  expect(sumEst([[300, 30], [400, null]])).toEqual([700, null]);
  const up = rollUp(new Map([["a", [[300, 30]]], ["b", [[400, 40]]], ["c", [[9, 9]]]]), (k) => (k === "c" ? null : "n1"));
  expect(up.get("n1")).toEqual([[700, 50]]);
  expect(up.size).toBe(1);
});

test("a restaurant fails on a closure, a C, or a score of 28 or more", () => {
  expect(failFlags({ score: 12, grade: "A", closed: false })).toBe(0);
  expect(failFlags({ score: 27, grade: "B", closed: false })).toBe(0);
  expect(failFlags({ score: 28, grade: null, closed: false })).toBe(FAIL.score);
  expect(failFlags({ score: 20, grade: "C", closed: false })).toBe(FAIL.grade_c);
  expect(failFlags({ score: 45, grade: "C", closed: true })).toBe(FAIL.closed | FAIL.grade_c | FAIL.score);
});

test("worst first: closed, then failing, then score, then most recent", () => {
  const r = (camis: string, failed: number, score: number | null, inspected: string) => ({ camis, failed, score, inspected });
  const list = [r("a", 0, 40, "2026-01-01"), r("b", FAIL.score, 30, "2026-01-01"), r("c", FAIL.closed, 20, "2025-01-01"), r("d", FAIL.score, 30, "2026-05-01")];
  expect(list.sort(worstFirst).map((x) => x.camis)).toEqual(["c", "d", "b", "a"]);
});

test("the ACS builder writes the fields the shared schema names", async () => {
  const { ACS_FIELDS } = await import("../src/sets/acs");
  const { ACS_FIELD_NAMES } = await import("@bludhaven/schema");
  expect(ACS_FIELDS.map((f) => f[0])).toEqual([...ACS_FIELD_NAMES]);
});

test("the lot-facts grid finds the true nearest point, within the limit", async () => {
  const { Grid, toXY } = await import("../src/sets/lotfacts");
  const g = new Grid<string>(250);
  const pts: [string, number, number][] = [["a", -73.99, 40.75], ["b", -73.985, 40.752], ["c", -73.9, 40.8]];
  for (const [id, lon, lat] of pts) g.add(...toXY(lon, lat), id);
  const [x, y] = toXY(-73.986, 40.7515);
  const hit = g.nearest(x, y, 5000)!;
  expect(hit.v).toBe("b");
  const brute = Math.min(...pts.map(([, lon, lat]) => Math.hypot(toXY(lon, lat)[0] - x, toXY(lon, lat)[1] - y)));
  expect(hit.d).toBeCloseTo(brute, 6);
  expect(hit.d).toBeGreaterThan(80);
  expect(hit.d).toBeLessThan(120);
  expect(g.nearest(...toXY(-74.2, 40.5), 1000)).toBeNull();
  // A point just across a cell edge is still found before a farther one in the home cell.
  const h = new Grid<string>(100);
  h.add(99, 50, "home");
  h.add(101, 0, "across");
  expect(h.nearest(99, 1, 1000)!.v).toBe("across");
});

test("the school query asks only for the headline measures", async () => {
  const { sqrQuery, SCHOOL_MEASURES } = await import("../src/sets/schools");
  const qy = sqrQuery(2021);
  expect(qy.$where).toStartWith("school_year >= 2021 AND metric_variable_name IN ('rating_mean_ela_all'");
  for (const v of Object.values(SCHOOL_MEASURES)) expect(qy.$where).toContain(`'${v}'`);
});

test("flood: FEMA codes, tiles and stormwater scenarios", async () => {
  const { femaCode, femaTiles, femaQuery, scenarioOf } = await import("../src/sets/floodmap");
  expect(femaCode("AE", null)).toBe("AE");
  expect(femaCode("VE", null)).toBe("VE");
  expect(femaCode("X", "0.2 PCT ANNUAL CHANCE FLOOD HAZARD")).toBe("0.2%");
  expect(femaCode("X", "AREA OF MINIMAL FLOOD HAZARD")).toBeNull();
  const tiles = femaTiles();
  expect(tiles.length).toBeGreaterThan(50);
  expect(tiles[0]).toBe("-74.2700,40.4900,-74.2100,40.5500");
  expect(femaQuery(tiles[0]!, 2000).where).toContain("DFIRM_ID = '360497'");
  const dir = "NYCFloodStormwaterFloodMaps/NYC Stormwater Flood Map - ";
  expect(scenarioOf(`${dir}Limited Flood (1.77 inches per hr) with Current Sea Levels/NYC_Stormwater_Flood_Map_Limited_Flood_1_77_inches_per_hr_with_Current_Sea_Levels.gdb`)).toBe(0);
  expect(scenarioOf(`${dir}Moderate Flood (2.13 inches per hr) with Current Sea Levels/x.gdb`)).toBe(1);
  expect(scenarioOf(`${dir}Moderate Flood (2.13 inches per hr) with 2050 Sea Level Rise/x.gdb`)).toBe(2);
  expect(scenarioOf(`${dir}Extreme Flood (3.66 inches per hr) with 2080 Sea Level Rise/x.gdb`)).toBe(3);
});

test("environment: NTAs map to their community district", async () => {
  const { cdOfNta, yearOf } = await import("../src/sets/environment");
  expect(cdOfNta("BK0101")).toBe("301");
  expect(cdOfNta("MN1201")).toBe("112");
  expect(cdOfNta("SI0391")).toBe("503");
  expect(cdOfNta("MN6401")).toBeNull(); // Central Park, a joint interest area
  expect(cdOfNta("QN8001")).toBeNull();
  expect(yearOf("2022")).toBe(2022);
  expect(yearOf("2015-2017")).toBeNull();
});

test("precincts: yearly counts grouped by the recorded precinct", async () => {
  const { precinctQuery, PRECINCT_MEASURES, LAW_CAT } = await import("../src/sets/precincts");
  const c = precinctQuery(PRECINCT_MEASURES.complaints![0]!, 2024);
  expect(c.$select).toBe("addr_pct_cd as p, law_cat_cd as c, count(*) as n");
  expect(c.$where).toBe("cmplnt_fr_dt >= '2024-01-01T00:00:00' and cmplnt_fr_dt < '2025-01-01T00:00:00'");
  expect(precinctQuery(PRECINCT_MEASURES.shootings![0]!, 2024).$group).toBe("p");
  expect(LAW_CAT.FELONY).toBe(LAW_CAT.F);
});

test("bike lanes: km by install year and class", async () => {
  const { byYear } = await import("../src/sets/bikelanes");
  expect(byYear([{ y: 2010, c: "I", km: 1.234 }, { y: 2010, c: "II", km: 2 }, { y: 2008, c: "III", km: 0.5 }, { y: null, c: "I", km: 1 }, { y: 2010, c: "I", km: 1 }, { y: 2012, c: "X", km: 9 }]))
    .toEqual([[0, 1, 0, 0, 0], [2008, 0, 0, 0.5, 0], [2010, 2.23, 2, 0, 0]]);
});

test("intersections: street pairs normalized, ordered and summed by year", async () => {
  const { normStreet, pairKey, addYear, total, worstFirst, collisionQuery } = await import("../src/sets/intersections");
  expect(normStreet(" East 14th  Street ")).toBe("E 14 ST");
  expect(normStreet("FIRST AVENUE")).toBe("1 AVE");
  expect(pairKey("MANHATTAN", "1 AVENUE", "E 14 STREET")).toBe(pairKey("MANHATTAN", "EAST 14TH ST", "First Ave"));
  expect(pairKey("BROOKLYN", "ATLANTIC AVE", "Atlantic Avenue")).toBeNull();
  expect(pairKey("BROOKLYN", "ATLANTIC AVE", null)).toBeNull();
  const m = addYear(new Map(), 2024, [
    { b: "MANHATTAN", s1: "1 AVENUE", s2: "E 14 STREET", n: "3", inj: "2", k: "0", ped: "1", cyc: "0", slat: "81.46", slon: "-147.96", ngeo: "2" },
    { b: "MANHATTAN", s1: "EAST 14TH ST", s2: "FIRST AVE", n: "1", inj: "1", k: "1", ped: "0", cyc: "1", slat: "0", slon: "0", ngeo: "0" },
  ]);
  addYear(m, 2020, [{ b: "MANHATTAN", s1: "1 AVE", s2: "E 14 ST", n: "5" }]);
  expect(m.size).toBe(1);
  const x = [...m.values()][0]!;
  expect(x.years.get(2024)).toEqual([4, 3, 1, 1, 1]);
  expect(total(x)).toEqual([9, 3, 1, 1, 1]);
  expect(total(x, 2021)).toEqual([4, 3, 1, 1, 1]);
  expect(x.slat / x.ngeo).toBeCloseTo(40.73);
  expect([[9, 1, 0], [1, 0, 1], [3, 5, 0]].sort(worstFirst)).toEqual([[1, 0, 1], [3, 5, 0], [9, 1, 0]]);
  expect(collisionQuery(2024, 0).$where).toContain("crash_date >= '2024-01-01T00:00:00'");
  // SoQL needs AS before every alias.
  for (const part of collisionQuery(2024, 0).$select.split(/,(?![^(]*\))/)) expect(part).toMatch(/ AS \w+$/);
});

test("pumsrent: weighted medians with replicate margins, by measure", async () => {
  const { weightedMedian, medianWithMoe, measuresOf, summarize, pumsYears, pumaVintage, MIN_SAMPLE } = await import("../src/sets/pumsrent");
  expect(weightedMedian([3000, 1000, 2000], [1, 1, 1])).toBe(2000);
  expect(weightedMedian([3000, 1000, 2000], [5, 1, 1])).toBe(3000);
  expect(weightedMedian([1000, 2000], [0, 0])).toBeNull();
  expect(measuresOf({ mv: 2, br: 1 })).toEqual(["all", "recent", "br1"]);
  expect(measuresOf({ mv: 5, br: 4 })).toEqual(["all", "br3"]);
  expect(pumsYears(2024)).not.toContain(2020);
  expect(pumsYears(2024)[0]).toBe(2012);
  expect([pumaVintage(2021), pumaVintage(2022)]).toEqual([2010, 2020]);
  // Above the old $3,500 cap, and identical replicates give no margin.
  const hs = Array.from({ length: MIN_SAMPLE }, (_, i) => ({ puma: "04121", mv: i % 2 ? 1 : 6, br: 1, rent: 4000 + i * 100, w: 10, reps: Array(80).fill(10) }));
  expect(medianWithMoe(hs)).toEqual([5400, 0, MIN_SAMPLE]);
  expect(medianWithMoe(hs.slice(1))[0]).toBeNull();
  const s = summarize(hs, (h) => h.puma).get("04121")!;
  expect(s[0]![0]).toBe(5400);
  expect(s[1]![2]).toBe(15); // recent movers: below the minimum sample
  expect(s[1]![0]).toBeNull();
});

test("ehdp: portal columns reshaped by measure, geography and place, in time order", async () => {
  const { reshape, ntaCode, plain } = await import("../src/sets/ehdp");
  expect(ntaCode("50101")).toBe("BX0101");
  expect(ntaCode("471503")).toBe("BK1503");
  expect(ntaCode("12345")).toBeNull();
  expect(plain('Rate per <a href="x">10,000</a>\n residents')).toBe("Rate per 10,000 residents");
  const order = new Map([[7, 1], [3, 0]]);
  const label = new Map([[7, "2023"], [3, "2019"]]);
  const out = reshape({ MeasureID: [1198, 1198, 1198, 1198], GeoType: ["CD", "CD", "NYCKIDS2017", "CD"], GeoID: [101, 101, 1, 102], TimePeriodID: [7, 3, 7, 7], Value: [13.8, 11.5, 2, null] }, order, label);
  expect(out).toEqual({ "1198": { CD: { "101": [["2019", 11.5], ["2023", 13.8]], "102": [["2023", null]] } } });
});

test("lotfacts: park edges densified to at most the step apart", async () => {
  const { densify } = await import("../src/sets/lotfacts");
  const pts = densify({ coordinates: [[0, 0], [0.001, 0]] }, 0.0002);
  expect(pts.length).toBe(6);
  expect(pts[5]).toEqual([0.001, 0]);
  expect(densify({ coordinates: [[[0, 0], [0, 0.0001]], [[1, 1], [1, 1.0001]]] }, 0.0002).length).toBe(4);
});

test("sets:monthly: zero-filled city and borough lanes; boroughs sum to the city when there is no city row", async () => {
  const { seriesOf, ymText, lastFull } = await import("../src/sets/monthly");
  const ym = (y: number, m: number) => y * 12 + m - 1;
  const out = seriesOf([
    { measure: "shootings", g: "BX", ym: ym(2024, 1), n: 3 },
    { measure: "shootings", g: "BK", ym: ym(2024, 1), n: 2 },
    { measure: "shootings", g: "BX", ym: ym(2024, 3), n: 1 },
    { measure: "shootings", g: "XX", ym: ym(2024, 3), n: 9 },
  ], (m) => m)!;
  expect(ymText(out.m0)).toBe("2024-01");
  expect(out.measures.shootings!.borough.BX).toEqual([3, 0, 1]);
  expect(out.measures.shootings!.borough.BK).toEqual([2, 0, 0]);
  expect(out.measures.shootings!.city).toEqual([5, 0, 1]);
  const withCity = seriesOf([{ measure: "a", g: "nyc", ym: 10, n: 7 }, { measure: "a", g: "MN", ym: 10, n: 4 }], (m) => m)!;
  expect(withCity.measures.a!.city).toEqual([7]);
  const city = Array(24).fill(100);
  city[23] = 10;
  expect(ymText(lastFull(city, ym(2023, 1)))).toBe("2024-11");
  expect(ymText(lastFull(city, ym(2023, 1), 2))).toBe("2024-09");
});

test("sets:area: square feet in State Plane to km², and park share capped at the land", async () => {
  const { km2, share, SQFT_PER_KM2 } = await import("../src/sets/area");
  expect(Math.round(SQFT_PER_KM2)).toBe(10763867);
  expect(km2(SQFT_PER_KM2 * 2.5)).toBe(2.5);
  expect(share(1, 4)).toBe(0.25);
  expect(share(5, 4)).toBe(1);
  expect(share(1, 0)).toBe(0);
});

test("closures in the last year, open again or not, most recent first", () => {
  const rows = [{ c: "a", last_closed: "2025-10-01" }, { c: "b", last_closed: null }, { c: "c", last_closed: "2026-03-02" }, { c: "d", last_closed: "2025-11-20" }];
  expect(recentClosures(rows, "2026-11-15").map((r) => r.c)).toEqual(["c", "d"]);
});

test("sets:projects: columns by candidate name, never others; BBLs and dates from either DOB system", async () => {
  const { pick, bblOf, isoDay, jobRow } = await import("../src/sets/projects");
  expect(pick({ job: ["job_filing_number", "job__"], desc: ["job_description"], nope: ["x"] }, ["job__", "owner_last_name", "job_description"])).toEqual({ job: "job__", desc: "job_description" });
  expect(bblOf("BROOKLYN", "00123", "7")).toBe("3001230007");
  expect(bblOf("3", "", "7")).toBeNull();
  expect(isoDay("03/07/2024")).toBe("2024-03-07");
  expect(isoDay("2024-03-07T00:00:00.000")).toBe("2024-03-07");
  const row = jobRow({ borough: "MANHATTAN", block: "16", lot: "180", job: "M00123-I1", type: "New Building", filed: "2025-02-01T00:00:00.000", u1: "120", desc: "  Erect a   12 story building " }, "now")!;
  expect(row[0]).toBe("1000160180");
  expect(row[9]).toBe(120);
  expect(row[11]).toBe("Erect a 12 story building");
});

test("sets:transit: wait, ride and transfer on a two-line toy schedule", async () => {
  const { graphOf, travelMatrix, parseCsv } = await import("../src/sets/transit");
  const csv = (s: string) => parseCsv(s.trim().split("\n").map((l) => l.trim()).join("\n"));
  const feed = {
    stops: csv(`stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station
      A,A,40.7,-74,1,
      B,B,40.71,-74,1,
      C,"C, the end",40.72,-74,1,
      AN,A,40.7,-74,,A
      BN,B,40.71,-74,,B
      CN,C,40.72,-74,,C`),
    calendar: csv(`service_id,monday\nW,1`),
    trips: csv(`route_id,trip_id,service_id,direction_id
      1,t1,W,0
      1,t2,W,0
      2,u1,W,0`),
    // Line 1 every 30 minutes (two trips in the 3-hour window would be 90 min headway; the wait caps at 15).
    stopTimes: csv(`trip_id,stop_id,arrival_time,departure_time,stop_sequence
      t1,AN,07:00:00,07:00:00,1
      t1,BN,07:05:00,07:05:00,2
      t2,AN,08:00:00,08:00:00,1
      t2,BN,08:04:00,08:04:00,2
      u1,BN,07:10:00,07:10:00,1
      u1,CN,07:20:00,07:20:00,2`),
    transfers: csv(`from_stop_id,to_stop_id,transfer_type,min_transfer_time\nB,B,2,120`),
  };
  const m = travelMatrix(graphOf(feed));
  const n = m.ids.length;
  const ix = (id: string) => m.ids.indexOf(id);
  expect(n).toBe(3);
  // A to B: wait 15 (capped), ride 4.5 median.
  expect(m.minutes[ix("A") * n + ix("B")]).toBe(20);
  // A to C: then change at B (2) and wait for line 2 (15, one trip), ride 10.
  expect(m.minutes[ix("A") * n + ix("C")]).toBe(47);
  expect(m.minutes[ix("C") * n + ix("A")]).toBe(255);
  // The graph the browser plans step-by-step trips on gives the table's time and the lines' signs.
  const { nodeGraph, tripGraph } = await import("../src/sets/transit");
  const g = graphOf({ ...feed, trips: feed.trips.map((t) => ({ ...t, trip_headsign: t.route_id === "1" ? "B" : "C, the end" })) });
  const tg = tripGraph(g, nodeGraph(g));
  expect(tg.lines).toEqual([["1", "N", "B"], ["2", "N", "C, the end"]]);
  expect(tg.nodes.length % 3).toBe(0);
  expect(tg.edges.length % 3).toBe(0);
  const { planTrip } = await import("../../../apps/web/src/lib/tripPlan");
  // Stations spread far apart, so walking the whole way never wins.
  const stations = m.ids.map((id) => [id, id, -74, id === "A" ? 40.7 : id === "B" ? 40.8 : 40.9, ""] as [string, string, number, number, string]);
  const p = planTrip({ ...tg, stations, walk_m_per_min: 80 } as never, [-74, 40.7], [-74, 40.9]);
  expect(Math.round(p.minutes)).toBe(47);
  expect(p.steps.filter((x) => x.kind === "ride").map((x) => (x as { route: string }).route)).toEqual(["1", "2"]);
});

test("sets:hpdopen: rows from the open violations table, class C first then newest", async () => {
  const { violationRow, worstFirst } = await import("../src/sets/hpdopen");
  const v = violationRow({ id: "1", bbl: "1000160180", cls: "c", desc: "  NO HEAT ", apt: "4B", issued: "2025-01-02T00:00:00.000", impair: "Y" })!;
  expect(v.bbl).toBe("1000160180");
  expect(v.row[1]).toBe("C");
  expect(v.row[2]).toBe("NO HEAT");
  expect(v.row[7]).toBe(true);
  expect(violationRow({ bbl: "0", cls: "C" })).toBeNull();
  const rows = [["a", "B", null, null, null, "2025-05-01"], ["b", "C", null, null, null, "2024-01-01"], ["c", "C", null, null, null, "2025-01-01"]];
  expect(rows.sort(worstFirst).map((r) => r[0])).toEqual(["c", "b", "a"]);
});

test("str reads a Socrata cell as text and never prints [object Object]", async () => {
  const { str } = await import("../src/sets/projects");
  expect([str("C"), str(1012340001), str(true), str(null), str(undefined), str({ a: 1 }), str(["x"])]).toEqual(["C", "1012340001", "true", "", "", "", ""]);
});

test("a bracket median interpolates inside the middle bracket and reads the open top as 'this or more'", async () => {
  const { bracketMedian, INCOME_BRACKETS } = await import("../src/sets/acs");
  const z = INCOME_BRACKETS.map(() => 0);
  // 100 households: 40 under $10k, 20 in $10–15k, 40 at $200k+. The 50th falls halfway into $10–15k.
  const a = [...z]; a[0] = 40; a[1] = 20; a[15] = 40;
  expect(bracketMedian(a)).toBe(12500);
  const top = [...z]; top[15] = 10; top[0] = 1;
  expect(bracketMedian(top)).toBe(200000);
  expect(bracketMedian(top, INCOME_BRACKETS, "null")).toBeNull();
  expect(bracketMedian(z)).toBeNull();
});

test("older tracts carry onto 2020 tracts by land share, and NYC rows only", async () => {
  const { parseTractRelationship, crosswalkBrackets, sumBrackets, INCOME_BRACKETS } = await import("../src/sets/acs");
  const text = [
    "﻿OID_TRACT_20|GEOID_TRACT_20|AREALAND_TRACT_20|GEOID_TRACT_10|AREALAND_TRACT_10|AREALAND_PART",
    "1|36061000100|100|36061000100|200|100",
    "2|36061000200|100|36061000100|200|100",
    "3|36061000200|100|36061000300|50|50",
    "4|06001400100|100|06001400100|100|100",
  ].join("\n");
  const rel = parseTractRelationship(text);
  expect([...rel.keys()]).toEqual(["36061000100", "36061000200"]);
  const b = (n: number) => INCOME_BRACKETS.map((_, i) => (i === 0 ? n : 0));
  const out = crosswalkBrackets(new Map([["36061000100", b(10)], ["36061000300", b(4)]]), rel);
  expect(out.get("36061000100")![0]).toBe(5);
  expect(out.get("36061000200")![0]).toBe(9);
  expect(sumBrackets(out, () => "x").get("x")![0]).toBe(14);
});

test("Data API bracket rows key tracts and counties by their full GEOIDs", async () => {
  const { parseApiBrackets, INCOME_BRACKETS } = await import("../src/sets/acs");
  const cols = INCOME_BRACKETS.map((_, i) => `B19001_${String(i + 2).padStart(3, "0")}E`);
  const t = parseApiBrackets([["NAME", ...cols, "state", "county", "tract"], ["x", ...cols.map((_, i) => String(i)), "36", "061", "000100"]], "tract");
  expect(t.get("36061000100")![3]).toBe(3);
  const c = parseApiBrackets([["NAME", ...cols, "state", "county"], ["x", ...cols.map(() => "-666666666"), "36", "005"]], "county");
  expect(c.get("36005")!.every((v) => v === 0)).toBe(true);
});

test("building records: lots from a bbl or borough-block-lot, DOB's text dates, newest first", async () => {
  const { recordRow, recordDay, yearWhere, newestFirst, RECORD_SOURCES } = await import("../src/sets/lotrecords");
  expect(recordDay("20240307", "yyyymmdd")).toBe("2024-03-07");
  expect(recordDay("2024-03-07T00:00:00.000", "ts")).toBe("2024-03-07");
  expect(yearWhere({ col: "issue_date", kind: "yyyymmdd" }, 2024)).toBe("issue_date >= '20240101' AND issue_date < '20250101'");
  const viol = recordRow({ lot: { bbl: "bbl" }, date: { col: "d", kind: "ts" } }, { bbl: "1009720001", date: "2025-01-02T00:00:00.000", id: 17, type: "C", detail: "  NO   HEAT ", status: "Open", apt: "4B" });
  expect(viol).toEqual({ bbl: "1009720001", row: ["2025-01-02", "17", "C", "NO HEAT", "Open", "4B", null] });
  const dob = recordRow({ lot: { boro: "b", block: "k", lot: "l" }, date: { col: "d", kind: "yyyymmdd" } }, { boro: "1", block: "00972", lot: "1", date: "20250102", amount: "$1,250" });
  expect(dob?.bbl).toBe("1009720001");
  expect(dob?.row[6]).toBe(1250);
  expect(recordRow({ lot: { bbl: "bbl" }, date: { col: "d", kind: "ts" } }, { bbl: "", date: "2025-01-02" })).toBeNull();
  expect([["2024-01-01", "b"], ["2025-01-01", "a"], ["2024-01-01", "a"]].sort(newestFirst)).toEqual([["2025-01-01", "a"], ["2024-01-01", "a"], ["2024-01-01", "b"]]);
  // No source selects a person's name.
  const cols = RECORD_SOURCES.flatMap((s) => Object.values(s.want).flat());
  expect(cols.filter((c) => /name|respondent|marshal|owner|filer|applicant/i.test(c))).toEqual([]);
});

test("building records: a day re-uploads only the blocks that changed, and earlier years stay a week", async () => {
  const { nextMaps, blockBodies, blockPath, pastIsStale, mergeLots, PER_LANE } = await import("../src/sets/lotrecords");
  const lot = (d: string, n = 1) => ({ records: { hpdviol: [[d, "1", "C", null, null, null, null]] }, total: { hpdviol: n } });
  const past = blockBodies(new Map([["1009720001", lot("2024-05-01")], ["1009720005", lot("2023-02-01")], ["1000010001", lot("2023-01-01")]]));
  expect([...past.keys()]).toEqual(["100001", "100972"]);
  const day1 = blockBodies(new Map([["1009720001", lot("2026-01-05")]]));
  const first = nextMaps(new Map(), past, day1);
  expect(first.upload.size).toBe(3);
  expect(first.maps.get("1009")!["100972"]).toEqual({ past: blockPath("100972", past.get("100972")!), now: blockPath("100972", day1.get("100972")!) });
  expect(first.maps.get("1000")!["100001"]).toEqual({ past: blockPath("100001", past.get("100001")!) });
  // The next day: earlier years kept, one block's year changed, a new block appears.
  const day2 = blockBodies(new Map([["1009720001", lot("2026-01-06")], ["1000010001", lot("2026-01-06")]]));
  const second = nextMaps(first.maps, undefined, day2);
  expect([...second.upload.keys()].sort()).toEqual([blockPath("100001", day2.get("100001")!), blockPath("100972", day2.get("100972")!)].sort());
  expect(second.maps.get("1009")!["100972"]!.past).toBe(first.maps.get("1009")!["100972"]!.past);
  expect(second.retired).toEqual([blockPath("100972", day1.get("100972")!)]);
  // The same records again upload nothing.
  expect(nextMaps(second.maps, undefined, day2).upload.size).toBe(0);
  // Earlier years: rebuilt after a week, on a new year, when missing, or when forced.
  const layer = { years: [2023, 2024, 2025], built: "2026-01-01T11:00:00Z", stamps: {}, counts: {}, lots: 1 };
  expect(pastIsStale(layer, [2023, 2024, 2025], new Date("2026-01-05T11:00:00Z"))).toBe(false);
  expect(pastIsStale(layer, [2023, 2024, 2025], new Date("2026-01-08T11:00:00Z"))).toBe(true);
  expect(pastIsStale(layer, [2024, 2025, 2026], new Date("2026-01-02T11:00:00Z"))).toBe(true);
  expect(pastIsStale(undefined, [2023, 2024, 2025], new Date())).toBe(true);
  expect(pastIsStale(layer, [2023, 2024, 2025], new Date("2026-01-02T11:00:00Z"), true)).toBe(true);
  // A reader merges a lot's layers: newest first, totals added.
  const m = mergeLots([lot("2024-05-01", 3), lot("2026-01-06", 2), undefined])!;
  expect(m.records.hpdviol!.map((r) => r[0])).toEqual(["2026-01-06", "2024-05-01"]);
  expect(m.total.hpdviol).toBe(5);
  expect(mergeLots([undefined])).toBeUndefined();
  const many = { records: { sales: Array.from({ length: PER_LANE }, (_, i) => [`2024-01-${String((i % 28) + 1).padStart(2, "0")}`, String(i)]) }, total: { sales: PER_LANE } };
  expect(mergeLots([many, many])!.records.sales!.length).toBe(PER_LANE);
});

test("building records: three days of builds share block files and delete the ones nothing names", async () => {
  const { buildLotRecords, RECORD_SOURCES } = await import("../src/sets/lotrecords");
  const { LocalStore } = await import("../src/publish/store");
  const { readControl, PUB } = await import("../src/publish/publish");
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const dir = await mkdtemp(`${tmpdir()}/lotrecords-`);
  const store = new LocalStore(dir);
  let day = "2026-01-05";
  let fail = "";
  const pulled: string[] = [];
  // Every source has one record a year at one lot; this year's record is dated today.
  const pull = (async (id: string, want: Record<string, string[]>, where: (c: Record<string, string>) => string) => {
    if (id === fail) throw new Error("timed out");
    const y = Number(where({}).match(/(\d{4})/)![1]);
    pulled.push(`${id}:${y}`);
    const cols = Object.fromEntries(Object.entries(want).map(([k, v]) => [k, v[0]!]));
    const d = y === 2026 ? day : `${y}-06-01`;
    const row = { id: "1", date: RECORD_SOURCES.find((s) => s.id === id)!.date.kind === "yyyymmdd" ? d.replace(/-/g, "") : d, bbl: "1009720001", boro: "1", block: "00972", lot: "1" };
    return { rows: [row, { ...row, bbl: "1000010001", block: "00001", lot: "1", date: row.date.replace(/^2026/, "2025") }], stamp: day, cols };
  }) as never;
  const current = async () => {
    const c = await readControl(store, "lotrecords");
    const m = JSON.parse(new TextDecoder().decode(await store.get(`${PUB}manifests/lotrecords/${c!.current}.json`)));
    const map = JSON.parse(new TextDecoder().decode(await store.get(`${PUB}${m.files.maps}1009.json`)));
    return { version: c!.current, entry: map["100972"] as { past: string; now: string }, files: m.files };
  };
  try {
    await buildLotRecords({ store, pull, today: new Date(`${day}T12:00:00Z`) });
    const a = await current();
    const index = JSON.parse(new TextDecoder().decode(await store.get(PUB + a.files.index)));
    expect(index.v).toBe(2);
    expect(index.from).toBe("2023-01-01");
    expect(index.layers.past.years).toEqual([2023, 2024, 2025]);
    const block = JSON.parse(new TextDecoder().decode(await store.get(PUB + a.entry.now)));
    expect(block["1009720001"].records.hpdviol[0][0]).toBe("2026-01-05");
    expect(pulled.filter((p) => p.endsWith(":2024")).length).toBe(RECORD_SOURCES.length);

    // The next day pulls only this year and keeps the earlier years' file.
    pulled.length = 0;
    day = "2026-01-06";
    await buildLotRecords({ store, pull, today: new Date(`${day}T12:00:00Z`) });
    const b = await current();
    expect(pulled.every((p) => p.endsWith(":2026"))).toBe(true);
    expect(b.entry.past).toBe(a.entry.past);
    expect(b.entry.now).not.toBe(a.entry.now);
    // Day one's file is still there for a reader holding day one's index.
    expect(await store.exists(PUB + a.entry.now)).toBe(true);

    // A source failing keeps the last version.
    fail = RECORD_SOURCES[0]!.id;
    day = "2026-01-07";
    const err = await buildLotRecords({ store, pull, today: new Date(`${day}T12:00:00Z`) }).catch((e: Error) => e);
    expect(String(err)).toContain("the last version stays");
    expect((await current()).version).toBe(b.version);

    // The day after, day one's file goes; day two's stays one more day.
    fail = "";
    await buildLotRecords({ store, pull, today: new Date(`${day}T12:00:00Z`) });
    const c = await current();
    expect(await store.exists(PUB + a.entry.now)).toBe(false);
    expect(await store.exists(PUB + b.entry.now)).toBe(true);
    expect(await store.exists(PUB + c.entry.now)).toBe(true);
    expect(await store.exists(PUB + c.entry.past)).toBe(true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("license-plate readers: operators merged from their spellings, directions as degrees, makers indexed", async () => {
  const { operatorOf, makerOf, directionOf, cameraRow, OPERATORS } = await import("../src/sets/alpr");
  expect(operatorOf({ operator: "New York City Department of Transportation" })).toBe("NYC DOT");
  expect(operatorOf({ operator: "NYC DOT" })).toBe("NYC DOT");
  expect(operatorOf({ operator: "New York Police Department" })).toBe("NYPD");
  expect(operatorOf({ operator: "New York City Police Department" })).toBe("NYPD");
  expect(operatorOf({ operator: "Westchester County Police" })).toBe("Other public");
  expect(operatorOf({ operator: "NYC M.T.A" })).toBe("MTA");
  expect(operatorOf({ operator: "Metropolitan Transit Authority" })).toBe("MTA");
  expect(operatorOf({ operator: "MTA Bridges and Tunnels" })).toBe("MTA Bridges and Tunnels");
  expect(operatorOf({ operator: "PANYNJ" })).toBe("Port Authority");
  expect(operatorOf({ operator: "Port Authority of New York and New Jersey" })).toBe("Port Authority");
  expect(operatorOf({ operator: "The Home Depot", "operator:type": "private" })).toBe("Private");
  expect(operatorOf({})).toBe("Not recorded");
  expect(makerOf({ manufacturer: "Ekin x spotter" })).toBe("Ekin");
  expect(makerOf({ brand: "Flock Safety" })).toBe("Flock Safety");
  expect(makerOf({})).toBe("Not recorded");
  expect(directionOf({ direction: "120" })).toBe(120);
  expect(directionOf({ direction: "NE" })).toBe(45);
  expect(directionOf({ "camera:direction": "90;270" })).toBe(90);
  expect(directionOf({ direction: "-10" })).toBe(350);
  expect(directionOf({ direction: "forward" })).toBeNull();
  const makers: string[] = [];
  const row = cameraRow({ type: "node", id: 42, lat: 40.7128001, lon: -74.0060004, timestamp: "2026-03-01T10:00:00Z", tags: { manufacturer: "Flock Safety", operator: "NYPD", direction: "200" } }, makers);
  expect(row).toEqual([-74.006, 40.7128, 200, OPERATORS.indexOf("NYPD"), 0, "n42", "2026-03-01"]);
  expect(cameraRow({ type: "node", id: 1, tags: {} }, makers)).toBeNull();
});

test("intersections: crashes with the borough left blank join the same pair in its borough", async () => {
  const { addYear, foldBlankBoroughs } = await import("../src/sets/intersections");
  const all = new Map();
  const row = (b: string | undefined, s1: string, s2: string, n: number, lat?: number, lon?: number) => ({ b, s1, s2, n: String(n), slat: String((lat ?? 0) * n), slon: String((lon ?? 0) * n), ngeo: String(lat ? n : 0) });
  // 2024: mostly blank; 2025: NYPD names the borough.
  addYear(all, 2024, [row(undefined, "ATLANTIC AVE", "FLATBUSH AVE", 9, 40.684, -73.977), row(undefined, "BROADWAY", "W 72 ST", 4), row(undefined, "MAIN ST", "OAK ST", 2, 40.6, -74.1)]);
  addYear(all, 2025, [row("BROOKLYN", "ATLANTIC AVE", "FLATBUSH AVE", 10, 40.684, -73.977), row("MANHATTAN", "BROADWAY", "W 72 ST", 5), row("QUEENS", "MAIN ST", "OAK ST", 3, 40.75, -73.83), row("STATEN ISLAND", "MAIN ST", "OAK ST", 1, 40.6001, -74.1)]);
  expect(foldBlankBoroughs(all)).toBe(3);
  expect(all.get("BROOKLYN|ATLANTIC AVE|FLATBUSH AVE").years.get(2024)[0]).toBe(9);
  expect(all.get("MANHATTAN|BROADWAY|W 72 ST").years.get(2024)[0]).toBe(4);
  // Two boroughs have that pair: the blank one joins the nearer.
  expect(all.get("STATEN ISLAND|MAIN ST|OAK ST").years.get(2024)[0]).toBe(2);
  expect(all.get("QUEENS|MAIN ST|OAK ST").years.get(2024)).toBeUndefined();
  expect([...all.keys()].some((k) => k.startsWith("?"))).toBe(false);
});

test("LODES jobs (ADR 0032): C000 summed by tract, and by ZCTA through the crosswalk", () => {
    const wac = "w_geocode,C000,CA01\n360610076001000,1200,5\n360610076001001,300,1\n360470001001000,40,2\n";
    const t = sumJobs(wac, (b) => b.slice(0, 11));
    expect(t.get("36061007600")).toBe(1500);
    expect(t.get("36047000100")).toBe(40);
    const z = blockZcta("tabblk2020,st,trct,zcta\n360610076001000,36,36061007600,10018\n360610076001001,36,36061007600,10036\n360470001001000,36,36047000100,99999\n");
    expect(z.size).toBe(2);
    const byZip = sumJobs(wac, (b) => z.get(b));
    expect(Object.fromEntries(byZip)).toEqual({ "10018": 1200, "10036": 300 });
  });
