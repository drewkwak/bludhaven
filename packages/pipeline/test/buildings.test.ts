import { describe, expect, test } from "bun:test";
import { Duck } from "../src/duck";
import { ORG_RE, sqlMonth } from "../src/buildings/build";
import { asPointSource, LOT_PULLS, PLUTO_FACTS } from "../src/buildings/sources";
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
