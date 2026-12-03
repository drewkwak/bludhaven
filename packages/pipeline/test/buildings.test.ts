import { describe, expect, test } from "bun:test";
import { Duck } from "../src/duck";
import { ORG_RE, sqlMonth } from "../src/buildings/build";
import { asPointSource, LOT_PULLS, LOT_REUSE, PLUTO_FACTS, RENTSTAB } from "../src/buildings/sources";
import { LANE_MEASURES } from "@bludhaven/schema/building";
import { queryFor } from "../src/sources/points/pull";

describe("building sources", () => {
  test("lot pulls group by lot and month and never select a name column", () => {
    const names = /(first_name|last_name|owner|entity_name|respondent|marshal|applicant|business_name)/i;
    for (const s of LOT_PULLS) {
      const ps = asPointSource(s);
      const q = queryFor(ps, ps.parts[0]!, 2024);
      expect(q.$select).not.toMatch(names);
      expect((q as { $group?: string }).$group).toMatch(/^(bbl|boro,block,lot)/);
    }
  });

  test("HPD violations keep their class; the 311 pull goes month by month", () => {
    const hpd = asPointSource(LOT_PULLS.find((s) => s.lane === "hpdviol")!);
    expect(queryFor(hpd, hpd.parts[0]!, 2024).$select).toBe("bbl as bbl, class as c, date_trunc_ym(novissueddate) as m, count(*) as n_events");
    const sr = LOT_PULLS.find((s) => s.lane === "311")!;
    expect(sr.chunk).toBe("month");
  });

  test("PLUTO's owner name is the only name column, and it is selected on purpose", () => {
    expect(PLUTO_FACTS.select).toContain("ownername");
    expect(PLUTO_FACTS.select.split(",").filter((c) => /name/.test(c)).map((c) => c.trim())).toEqual(["ownername"]);
  });

  test("every date shape the sources use becomes the same month index", async () => {
    const d = await Duck.open();
    const rows = await d.all<{ m: number }>(`SELECT ${sqlMonth("x")} m FROM (VALUES ('2026-01-01T00:00:00.000'), ('20260110'), ('01/15/2026'), ('1/5/2026'), ('nonsense')) t(x)`);
    expect(rows.map((r) => r.m)).toEqual([312, 312, 312, 312, null as unknown as number]);
    d.close();
  });

  test("organization owners are recognized; a person's trust or estate is not", async () => {
    const d = await Duck.open();
    const rows = await d.all<{ o: string; org: boolean }>(`SELECT o, regexp_matches(o, '${ORG_RE}') org FROM (VALUES
      ('350 FIFTH AVENUE LLC'), ('NYC HOUSING AUTHORITY'), ('JOHN SMITH'), ('ESTATE OF JANE DOE'), ('JANE DOE REVOCABLE TRUST'), ('CITY OF NEW YORK')) t(o)`);
    expect(Object.fromEntries(rows.map((r) => [r.o, r.org]))).toEqual({
      "350 FIFTH AVENUE LLC": true, "NYC HOUSING AUTHORITY": true, "JOHN SMITH": false,
      "ESTATE OF JANE DOE": false, "JANE DOE REVOCABLE TRUST": false, "CITY OF NEW YORK": true,
    });
    d.close();
  });
});

describe("block files", () => {
  test("nulls are dropped wherever they sit in an object", async () => {
    const { dropNulls } = await import("../src/buildings/build");
    const o = { a: "1 W 33 ST", aka: null, z: "10118", o: null, e: { hpdviol: [1, 2] }, lat: null };
    const out = dropNulls(JSON.stringify(o));
    expect(JSON.parse(out)).toEqual({ a: "1 W 33 ST", z: "10118", e: { hpdviol: [1, 2] } });
    expect(dropNulls('{"a":null}')).toBe("{}");
  });
});

describe("report card sources", () => {
  test("sums ride along as n_<measure>, and every measure has a source", () => {
    const sales = asPointSource(LOT_PULLS.find((s) => s.id === "w2pb-icbu")!);
    expect(queryFor(sales, sales.parts[0]!, 2024).$select).toContain("sum(sale_price) as n_usd");
    const bed = asPointSource(LOT_PULLS.find((s) => s.lane === "bedbug")!);
    expect(queryFor(bed, bed.parts[0]!, 2024).$select).toContain("sum(infested_dwelling_unit_count) as n_units");
    const have = new Set([
      ...LOT_PULLS.flatMap((s) => [s.key ?? s.lane, ...Object.keys(s.sums ?? {}).map((k) => `${s.lane}.${k}`)]),
      ...LOT_REUSE.flatMap((s) => Object.keys(s.sums ?? {}).map((k) => `${s.lane}.${k}`)),
    ]);
    for (const m of LANE_MEASURES) expect(have.has(m.key)).toBe(true);
  });

  test("open violations are a snapshot in their own folder; rodent visits are inspections only", () => {
    const open = LOT_PULLS.find((s) => s.key === "hpdviol.open")!;
    expect(open.snapshot).toBe(true);
    expect(open.dir).not.toBe(open.id);
    const ps = asPointSource(open);
    expect(queryFor(ps, ps.parts[0]!, 2024).$where).toContain("violationstatus = 'Open'");
    const rat = asPointSource(LOT_PULLS.find((s) => s.lane === "rodent")!);
    const q = queryFor(rat, rat.parts[0]!, 2024);
    expect(q.$where).toContain("('INITIAL', 'COMPLIANCE')");
    expect((q as { $group?: string }).$group).toBe("boro,block,lot,c,m");
  });

  test("stabilized-unit columns match each file's header, and only BBL and counts are read", () => {
    expect(RENTSTAB.map((r) => r.col(r.years[0]))).toEqual(["2007uc", "uc2018"]);
    for (const r of RENTSTAB) expect(r.col(2010)).not.toMatch(/name|owner/);
  });
});

test("a changed query changes the pull's signature", async () => {
  const { querySig } = await import("../src/buildings/pull");
  const sales = LOT_PULLS.find((s) => s.id === "w2pb-icbu")!;
  expect(querySig(sales)).toBe(querySig({ ...sales }));
  expect(querySig({ ...sales, sums: undefined })).not.toBe(querySig(sales));
});

describe("citywide open violations", () => {
  test("ranks by open violations, and per home among lots with six or more", async () => {
    const { cityTop } = await import("../src/buildings/build");
    const lot = (bbl: string, u: number | null, open: number, c = 0) => ({ bbl, a: `${bbl} ST`, u, open, c, hpd: 1 });
    const f = cityTop([lot("1000010001", 200, 90, 3), lot("1000010002", 6, 30, 1), lot("1000010003", 2, 40), lot("1000010004", null, 90, 5)], 3);
    expect(f.most.map((r) => r[0])).toEqual(["1000010004", "1000010001", "1000010003"]);
    expect(f.perHome.map((r) => r[0])).toEqual(["1000010002", "1000010001"]);
    expect(f.most[1]).toEqual(["1000010001", "1000010001 ST", 200, 90, 3, 1]);
  });
});

test("the peers file counts each verdict lane by borough, size band and year (QA-126)", async () => {
  const { peerFile } = await import("../src/buildings/build");
  const f = peerFile(
    [{ boro: "1", band: 100, lots: 2, homes: 9000 }],
    [
      { boro: "1", band: 100, lane: "hpdviol", y: 2025, n: 40 },
      { boro: "1", band: 100, lane: "hpdviol", y: 2026, n: 10 },
      { boro: "1", band: 100, lane: "evict", y: 2019, n: 5 },
      { boro: "2", band: 6, lane: "hpdviol", y: 2025, n: 3 },
    ],
    [2024, 2025, 2026],
  );
  expect(f.rows["1:100"]).toEqual({ lots: 2, homes: 9000, n: { hpdviol: [0, 40, 10] } });
  expect(f.rows["2:6"]).toBeUndefined();
  expect(f.bands[0]).toBe(3);
});

test("a condo apartment's sale counts on its billing lot when DOF names one on the same block", async () => {
  const { billingLot } = await import("../src/buildings/build");
  const sales = asPointSource(LOT_PULLS.find((s) => s.lane === "sales")!);
  expect((queryFor(sales, sales.parts[0]!, 2024) as { $group?: string }).$group).toBe("boro,block,lot,bbl,m");
  const d = await Duck.open();
  try {
    const at = async (bill: string | null, unit: string) =>
      (await d.one<{ b: string }>(`SELECT ${billingLot(bill == null ? "NULL::VARCHAR" : `'${bill}'`, `'${unit}'`)} b`))!.b;
    expect(await at("4010077501", "4010071013")).toBe("4010077501");
    expect(await at(null, "5015481039")).toBe("5015481039");
    expect(await at("", "5015481039")).toBe("5015481039");
    // A billing lot on another block is a tagging slip.
    expect(await at("4009737501", "4010071039")).toBe("4010071039");
  } finally {
    d.close();
  }
});
