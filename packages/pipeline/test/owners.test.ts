import { describe, expect, test } from "bun:test";
import { addressKey, isNetworkId, networkShard, orgKey } from "@bludhaven/schema/owners";
import { citySvg, networkFile, networkId } from "../src/owners/build";
import { HPD_CONTACTS, HPD_REGISTRATIONS } from "../src/owners/build";
import { asOrg, keepDeed, readDeeds } from "../src/owners/acris";
import { tmpdir } from "node:os";
import { eligible, mend, namesSomething, showable, plutoAddressKey, resolve, type Contact, type LotFact } from "../src/owners/resolve";

const lot = (bbl: string, u: number | null, o: string | null = null, extra: Partial<LotFact> = {}): LotFact =>
  ({ bbl, a: `${Number(bbl.slice(6))} TEST STREET`, z: "10001", o, u, lu: "2", c: "C1", lon: -73.9, lat: 40.7, ...extra });
const facts = (...ls: LotFact[]) => new Map(ls.map((l) => [l.bbl, l]));
let reg = 0;
/** One registration: a corporate owner and a head officer, both at a business address. */
const registration = (bbl: string, corp: string | null, officer: [string, string] | null, at: [string, string, string]): Contact[] => {
  const r = String(++reg);
  const base = { bbl, reg: r, house: at[0], street: at[1], zip: at[2], first: null, last: null, corp: null };
  return [
    ...(corp ? [{ ...base, type: "CorporateOwner", corp }] : []),
    ...(officer ? [{ ...base, type: "HeadOfficer", first: officer[0], last: officer[1] }] : []),
  ];
};
const seen: string[] = [];
const hash = (s: string) => {
  if (!seen.includes(s)) seen.push(s);
  return `h${seen.indexOf(s) + 1}`;
};
const run = (f: Map<string, LotFact>, c: Contact[]) => resolve(f, c, hash, networkId);
const lotsOf = (r: ReturnType<typeof run>) => r.networks.map((n) => [...n.lots].sort());

describe("names and addresses", () => {
  test("organization spellings match", () => {
    expect(orgKey("123 Main Street, L.L.C.")).toBe(orgKey("123 MAIN ST LLC"));
    expect(orgKey("The Acme Realty Company")).toBe(orgKey("ACME REALTY CO"));
    expect(orgKey("ACME HOLDINGS INC")).not.toBe(orgKey("ACME HOLDINGS LLC"));
  });
  test("business addresses match across HPD and PLUTO spellings, without the unit", () => {
    expect(addressKey("185", "Madison Avenue", "10016-1234")).toBe(addressKey("185", "MADISON AVE", "10016"));
    expect(addressKey("10", "West 5th Street", "10011")).toBe(plutoAddressKey("10 WEST 5 STREET", "10011"));
    expect(addressKey("", "MADISON AVE", "10016")).toBeNull();
    expect(addressKey("1", "MAIN ST", "")).toBeNull();
  });
  test("filler names never become a key", () => {
    expect(namesSomething(orgKey("LLC"))).toBe(false);
    expect(namesSomething(orgKey("Same as above"))).toBe(false);
    expect(namesSomething(orgKey("123 MAIN LLC"))).toBe(true);
  });
  test("ids and shards", () => {
    expect(isNetworkId(networkId("org:ACME LLC"))).toBe(true);
    expect(networkId("org:ACME LLC")).toBe(networkId("org:ACME LLC"));
    expect(networkShard("3012340056")).toBe("3012");
  });
});

describe("which lots take part", () => {
  test("one- and two-family homes, co-ops, condos and public lots carry no keys", () => {
    expect(eligible(lot("3000010001", 2))).toBe(false);
    expect(eligible(lot("3000010001", 1, "ACME LLC"))).toBe(false);
    expect(eligible(lot("3000010001", 40, null, { c: "D4" }))).toBe(false);
    expect(eligible(lot("3000010001", 40, null, { c: "R4" }))).toBe(false);
    expect(eligible(lot("3000010001", 40, "100 MAIN OWNERS CORP"))).toBe(false);
    expect(eligible(lot("3000010001", 40, "NYC HOUSING AUTHORITY"))).toBe(false);
    expect(eligible(lot("3000010001", 40, "METROPOLITAN TRANSPORTATION AUTHORITY"))).toBe(false);
    expect(eligible(lot("3000010001", 6, "ACME LLC"))).toBe(true);
    expect(eligible(lot("3000010001", 0, "ACME LLC", { lu: "5" }))).toBe(true);
  });
});

describe("networks", () => {
  const office: [string, string, string] = ["10", "MAIN ST", "11201"];
  test("LLCs that share an owner's office and head officer are one network", () => {
    const f = facts(lot("3000010001", 10), lot("3000010002", 8), lot("3000010003", 20), lot("3000010004", 6));
    const c = [
      ...registration("3000010001", "1 ELM LLC", ["Jane", "Roe"], office),
      ...registration("3000010002", "2 ELM LLC", ["Jane", "Roe"], office),
      ...registration("3000010003", "3 ELM LLC", null, office),
      ...registration("3000010004", "9 OAK LLC", ["Sam", "Poe"], ["1", "OTHER ST", "11211"]),
    ];
    const r = run(f, c);
    expect(lotsOf(r)).toEqual([["3000010001", "3000010002", "3000010003"]]);
  });

  test("the same LLC name links its lots, and PLUTO's owner brings in lots HPD does not register", () => {
    const f = facts(lot("1000010001", 30), lot("1000010002", 0, "ACME 5 L.L.C.", { lu: "5" }));
    const r = run(f, registration("1000010001", "ACME 5 LLC", null, ["1", "A ST", "10001"]));
    expect(lotsOf(r)).toEqual([["1000010001", "1000010002"]]);
    expect(orgKey(r.networks[0]!.name)).toBe("ACME 5 LLC");
  });

  test("a network is named after the organization with the most homes, not the most lots", () => {
    const at: [string, string, string] = ["345", "PARK AVE", "10154"];
    const f = facts(lot("1009720001", 8000), lot("4021610001", 400), lot("4021610002", 400), lot("4021610003", 400));
    const c = [
      ...registration("1009720001", "BPP ST OWNER LLC", ["Ann", "Lee"], at),
      ...registration("4021610001", "BPP TOWER OWNER LLC", ["Ann", "Lee"], at),
      ...registration("4021610002", "BPP TOWER OWNER LLC", ["Ann", "Lee"], at),
      ...registration("4021610003", "BPP TOWER OWNER LLC", ["Ann", "Lee"], at),
    ];
    const r = run(f, c);
    expect(lotsOf(r)).toEqual([["1009720001", "4021610001", "4021610002", "4021610003"]]);
    expect(orgKey(r.networks[0]!.name)).toBe("BPP ST OWNER LLC");
  });

  test("a one- or two-family home joins nothing, even with a matching name", () => {
    const f = facts(lot("3000020001", 2, "ACME LLC"), lot("3000020002", 2, "ACME LLC"), lot("3000020003", 12, "ACME LLC"));
    expect(lotsOf(run(f, []))).toEqual([]);
  });

  test("a co-op's managing agent does not join the co-ops it manages", () => {
    const agent: [string, string, string] = ["500", "FIFTH AVE", "10036"];
    const f = facts(lot("1000030001", 80), lot("1000030002", 60));
    const c = [
      ...registration("1000030001", "100 PARK OWNERS CORP", ["Ann", "Lee"], agent),
      ...registration("1000030002", "200 PARK TENANTS CORP", ["Bo", "Kim"], agent),
    ];
    expect(lotsOf(run(f, c))).toEqual([]);
  });

  test("a firm's address serving many owners does not link them; agents never count", () => {
    const firm: [string, string, string] = ["1", "BROADWAY", "10004"];
    const ls = Array.from({ length: 6 }, (_, i) => lot(`1000040${String(i + 1).padStart(3, "0")}`, 10));
    const c = ls.flatMap((l, i) => registration(l.bbl, `OWNER ${i} LLC`, [`First${"ABCDEF"[i]}`, `Last${"ABCDEF"[i]}`], firm));
    // Agents at one address for every lot: ignored.
    for (const l of ls) c.push({ bbl: l.bbl, reg: "a" + l.bbl, type: "Agent", corp: "BIG AGENT INC", first: null, last: null, house: "9", street: "AGENT ST", zip: "10004" });
    expect(lotsOf(run(facts(...ls), c))).toEqual([]);
  });

  test("one small key that alone joins two landlords is cut", () => {
    // Two landlords of six lots each, each with its own office; one lot of each carries the same
    // stray owner name (a sold building still registered to the seller).
    const ls: LotFact[] = [];
    const c: Contact[] = [];
    for (const [g, at] of [["A", ["1", "ONE ST", "11201"]], ["B", ["2", "TWO ST", "10001"]]] as const)
      for (let i = 1; i <= 6; i++) {
        const b = `${g === "A" ? 3 : 1}0001${String(i).padStart(4, "0")}`.padEnd(10, "0").slice(0, 10);
        ls.push(lot(b, 10, i === 1 ? "STRAY 9 LLC" : null));
        c.push(...registration(b, `${g} ${i} LLC`, null, [...at]));
      }
    const r = run(facts(...ls), c);
    expect(r.networks.map((n) => n.lots.length)).toEqual([6, 6]);
    expect(r.stats.cutBridges).toBe(1);
  });

  test("a network needs a lot with three or more homes", () => {
    const f = facts(lot("2000050001", 0, "ACME GARAGE LLC", { lu: "7" }), lot("2000050002", 0, "ACME GARAGE LLC", { lu: "7" }));
    expect(lotsOf(run(f, []))).toEqual([]);
  });
});

describe("what is published", () => {
  test("no person's name, hash or key appears in a network file; home addresses are withheld", () => {
    seen.length = 0;
    const home: [string, string, string] = ["77", "QUIET LANE", "11375"];
    const f = facts(lot("4000060001", 12), lot("4000060002", 9), lot("4000069999", 1, null, { a: "77 QUIET LANE", z: "11375" }));
    const c = [
      ...registration("4000060001", "A ONE LLC", ["Zebulon", "Quixote"], home),
      ...registration("4000060002", "A TWO LLC", ["Zebulon", "Quixote"], home),
    ];
    const r = run(f, c);
    expect(seen.some((s) => s.includes("ZEBULON QUIXOTE"))).toBe(true);
    const body = JSON.stringify(networkFile(r.networks[0]!, f, { hpd: null, pluto: null }));
    expect(body).not.toMatch(/ZEBULON|QUIXOTE|Zebulon|Quixote/);
    for (const h of seen.map((_, i) => `h${i + 1}`)) expect(body).not.toContain(`"${h}"`);
    expect(body).not.toContain("QUIET");
    const file = JSON.parse(body) as ReturnType<typeof networkFile>;
    expect(file.keys.find((k) => k.k === "person")).toEqual({ k: "person", label: null, hidden: "person", n: 2 });
    expect(file.keys.find((k) => k.k === "addr")).toMatchObject({ label: null, hidden: "home" });
    expect(file.orgs).toEqual([["A ONE LLC", 1], ["A TWO LLC", 1]]);
    expect(file.lots.map((l) => l[0])).toEqual(["4000060001", "4000060002"]);
  });

  test("an office on a lot with three or more homes is shown and anchors the network when it links the most", () => {
    const at: [string, string, string] = ["185", "MADISON AVENUE", "10016"];
    const ls = [1, 2, 3, 4].map((i) => lot(`1000070${String(i).padStart(3, "0")}`, 10));
    const f = facts(...ls, lot("1008600001", 40, "OFFICE BLDG LLC", { a: "185 MADISON AVENUE", z: "10016", lu: "5" }));
    const r = run(f, ls.flatMap((l, i) => registration(l.bbl, `UNIT ${i} LLC`, null, at)));
    const file = networkFile(r.networks[0]!, f, { hpd: null, pluto: null });
    expect(file.keys[0]).toEqual({ k: "addr", label: "185 MADISON AVENUE", n: 4 });
    expect(file.office).toBe(true);
    // Named after an organization on its lots, never the office's address (audit M).
    expect(file.name).toMatch(/^UNIT \d LLC$/);
  });

  test("the HPD pulls: registrations name no one; contacts are the one reviewed exception", () => {
    expect(HPD_REGISTRATIONS.select).not.toMatch(/firstname|lastname|corporationname|owner/i);
    expect(HPD_CONTACTS.select).toMatch(/firstname/);
    expect(HPD_CONTACTS.select).not.toMatch(/\btitle\b/);
  });
});

describe("ACRIS deeds", () => {
  test("only deeds where every party is an organization are kept, and no person's name survives", () => {
    expect(asOrg("Acme 1 L.L.C.")).toBe("ACME 1 L.L.C.");
    expect(asOrg("SMITH, JOHN")).toBeNull();
    expect(asOrg("WELLS FARGO BANK NA AS TRUSTEE")).toBeNull();
    expect(asOrg("CITY OF NEW YORK")).toBeNull();
    expect(asOrg("NEW YORK CITY ECONOMIC DEVELOPMENT CORPORATION")).toBeNull();
    expect(asOrg("100 MAIN OWNERS CORP")).toBeNull();
    expect(keepDeed([{ type: "1", name: "ACME 1 LLC" }, { type: "2", name: "ACME 2 LLC" }])).toEqual([["ACME 1 LLC", "ACME 2 LLC"]]);
    expect(keepDeed([{ type: "1", name: "ACME 1 LLC" }, { type: "1", name: "DOE, JANE" }, { type: "2", name: "ACME 2 LLC" }])).toBeNull();
    expect(keepDeed([{ type: "1", name: "ACME 1 LLC" }, { type: "2", name: "Acme 1, L.L.C." }])).toBeNull();
    expect(keepDeed([{ type: "1", name: "ACME 1 LLC" }])).toBeNull();
  });
  test("a nominal deed joins two companies' lots, and shows on the deed's lot only", () => {
    const f = facts(lot("1000010001", 10, "ALPHA ONE LLC"), lot("1000010002", 8, "ALPHA ONE LLC"), lot("1000010003", 6, "BETA TWO LLC"), lot("1000010004", 5, "BETA TWO LLC"));
    expect(lotsOf(run(f, []))).toHaveLength(2);
    const r = resolve(f, [], hash, networkId, [{ bbl: "1000010003", grantor: "ALPHA ONE LLC", grantee: "BETA TWO LLC" }]);
    expect(lotsOf(r)).toEqual([["1000010001", "1000010002", "1000010003", "1000010004"]]);
    const d = r.networks[0]!.keys.find((k) => k.kind === "deed")!;
    expect(d).toMatchObject({ label: "ALPHA ONE LLC", to: "BETA TWO LLC", lots: ["1000010003"] });
    const file = networkFile(r.networks[0]!, f, { hpd: null, pluto: null });
    expect(file.keys.find((k) => k.k === "deed")).toEqual({ k: "deed", label: "ALPHA ONE LLC", n: 1, to: "BETA TWO LLC" });
    expect(file.lots.find((l) => l[0] === "1000010001")![3].some((i) => file.keys[i]!.k === "deed")).toBe(false);
  });
  test("a deed on a one- or two-family home, or one nominal deed between two large landlords, joins nothing", () => {
    const big = (p: string, o: string) => Array.from({ length: 6 }, (_, i) => lot(`${p}${String(i + 1).padStart(4, "0")}`, 10, o));
    const f = facts(...big("100001", "ALPHA ONE LLC"), ...big("100002", "BETA TWO LLC"), lot("1000030001", 2, "ALPHA ONE LLC"));
    const home = resolve(f, [], hash, networkId, [{ bbl: "1000030001", grantor: "ALPHA ONE LLC", grantee: "BETA TWO LLC" }]);
    expect(lotsOf(home)).toHaveLength(2);
    const one = resolve(f, [], hash, networkId, [{ bbl: "1000010001", grantor: "ALPHA ONE LLC", grantee: "BETA TWO LLC" }]);
    expect(lotsOf(one)).toHaveLength(2);
    expect(one.stats.cutBridges).toBe(1);
  });
  test("the deed file reads back names with commas and quotes", async () => {
    const file = `${tmpdir()}/acris-deeds-${process.pid}.csv`;
    await Bun.write(file, 'document_id,recorded,bbl,grantor,grantee\n2019010700512001,2019-01-07,1000010001,"ACME, ONE LLC","THE ""BEST"" LLC"\n');
    expect(await readDeeds(file)).toEqual([{ doc: "2019010700512001", recorded: "2019-01-07", bbl: "1000010001", grantor: "ACME, ONE LLC", grantee: 'THE "BEST" LLC' }]);
  });
});

describe("the city ground", () => {
  test("every lot is one cell; two lots in a cell draw once; lots outside the frame or without a point draw nothing", () => {
    const svg = citySvg([lot("1000010001", 5), lot("1000010002", 5), lot("1000010003", 5, null, { lon: -73.95, lat: 40.65 }),
      lot("1000010004", 5, null, { lon: null, lat: null }), lot("1000010005", 5, null, { lon: -75, lat: 40.7 })]);
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 987 1000">')).toBe(true);
    expect(svg.match(/M\d+ \d+h3v3h-3z/g)).toHaveLength(2);
  });
});

describe("names never shown", () => {
  test("words a fixed-width file split across a wrap are joined again", () => {
    expect(mend("ACME HOUSING CO MPANY")).toBe("ACME HOUSING COMPANY");
    expect(mend("RIVER DE VELOPMENT LLC")).toBe("RIVER DEVELOPMENT LLC");
    expect(mend("ELM HOUSING DEVELOPMENT FUN D COMPANY")).toBe("ELM HOUSING DEVELOPMENT FUND COMPANY");
    expect(mend("REAL ESTATE GROUP LLC")).toBe("REAL ESTATE GROUP LLC");
  });

  test("a person or a court receiver is never a showable name", () => {
    expect(showable("HARRY RUBIN")).toBe(false);
    expect(showable("ARIEL E BELEN AS RECEIVER")).toBe(false);
    expect(showable("ACME 5 LLC")).toBe(true);
  });

  test("a split HDFC is still a co-op and takes no part", () => {
    expect(eligible(lot("2000010001", 40, "ELM HOUSING DEVELOPMENT FUN D CO INC"))).toBe(false);
  });

  test("a person filed as the corporate owner links by a hash and never names the network", () => {
    const office: [string, string, string] = ["5", "PINE ST", "10002"];
    const f = facts(lot("1000030001", 20), lot("1000030002", 12), lot("1000030003", 9, "ARIEL E BELEN AS RECEIVER"), lot("1000030004", 9, "ARIEL E BELEN AS RECEIVER"));
    const r = run(f, [...registration("1000030001", "HARRY RUBIN", null, office), ...registration("1000030002", "HARRY RUBIN", null, office)]);
    expect(lotsOf(r)).toEqual([["1000030001", "1000030002"]]);
    const n = r.networks[0]!;
    expect(n.name).not.toContain("RUBIN");
    expect(JSON.stringify([...n.keys, ...n.orgs, ...n.lotOrg])).not.toMatch(/RUBIN|BELEN/);
    expect(n.keys.some((k) => k.kind === "person" && k.label === null)).toBe(true);
  });
});
