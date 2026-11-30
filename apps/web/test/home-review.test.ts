// The renter's review of 13 home reports (Nov 30): facts that were wrong, misleading or buried.
import { describe, expect, test } from "bun:test";
import { monthIndex, type Lot } from "@bludhaven/schema/building";
import { saleWatch } from "../src/features/dossier/afterSale";
import { candidates, housingKind, type HomeFacts } from "../src/features/dossier/headlines";
import { buildingClass } from "../src/features/dossier/format";
import { lifeOf, type LotDeeds } from "../src/features/dossier/life";

const END = monthIndex(2026, 11);
const lot = (x: Partial<Lot> = {}): Lot =>
  ({
    a: "1 EXAMPLE PLACE",
    z: "10468",
    t: null,
    u: 1116,
    ut: 1116,
    y: 1950,
    f: 16,
    c: "D7",
    lu: "3",
    lon: null,
    lat: null,
    e: {},
    ...x,
  }) as Lot;
const base = (x: Partial<HomeFacts> = {}): HomeFacts => ({ bbl: "2032260053", lot: lot(), end: END, ...x });
const keys = (f: HomeFacts) => candidates(f).map((h) => h.key);

describe("a sale of one apartment is not a new owner", () => {
  const rs = [2023, 9, 2024, 9];
  test("a share sold for $266,000 in a 1,116-home building is no building sale", () => {
    expect(saleWatch(lot({ e: { sales: [END - 1, 1], "sales.usd": [END - 1, 266_000] }, rs }), END)).toBeNull();
  });
  test("a lot that sells apartment by apartment is no building sale, even at a high price", () => {
    const e = {
      sales: [END - 9, 1, END - 6, 1, END - 3, 1, END - 1, 1],
      "sales.usd": [END - 9, 9e7, END - 6, 9e7, END - 3, 9e7, END - 1, 9e7],
    };
    expect(saleWatch(lot({ e, rs }), END)).toBeNull();
  });
  test("the whole building sold for its price still warns", () => {
    expect(saleWatch(lot({ e: { sales: [END - 1, 1], "sales.usd": [END - 1, 2e8] }, rs }), END)).not.toBeNull();
  });
  test("a co-op's report never says the building sold", () => {
    const sale = saleWatch(lot({ e: { sales: [END - 1, 1], "sales.usd": [END - 1, 2e8] }, rs }), END);
    expect(keys(base({ lot: lot({ c: "D4" }), sale }))).not.toContain("sale");
  });
});

test("co-op building classes say co-op", () => {
  expect(buildingClass("D4")).toBe("co-op apartment building");
  expect(housingKind(lot({ c: "D4" }))).toBe("coop");
});

describe("a new building's first tax bills", () => {
  const stab = {
    first: { year: 2017, units: 709 },
    peak: { year: 2017, units: 709 },
    last: { year: 2024, units: 212 },
  };
  test("a drop from the first bills of a new building isn't called lost", () => {
    const h = candidates(base({ lot: lot({ u: 709, y: 2013, c: "D7" }), stab })).find((x) => x.key === "stab-lost")!;
    expect(h.title).toBe(
      "212 apartments here are rent-stabilized on the 2024 tax bill, down from 709 on its first bills in 2017.",
    );
    expect(h.tone).toBe("typical");
  });
  test("an old building's drop still is", () => {
    const h = candidates(base({ lot: lot({ u: 709, y: 1960 }), stab })).find((x) => x.key === "stab-lost")!;
    expect(h.title).toContain("has lost 497");
  });
});

describe("condos rented by one owner", () => {
  const condo = lot({ c: "RM", u: 709 });
  test("few apartments ever sold on their own: no 'lease with that apartment's owner'", () => {
    expect(keys(base({ lot: condo, deeds: { units: { sold: 33 } } }))).not.toContain("kind");
  });
  test("a condo whose apartments sell keeps the line", () => {
    expect(keys(base({ lot: condo, deeds: { units: { sold: 500 } } }))).toContain("kind");
  });
});

describe("a whole-building sale in the last ten years", () => {
  const deeds: LotDeeds = { sales: [["2018-05-15", 870_000_000, 15, null]] };
  test("makes a headline, with the other properties on the deed", () => {
    const h = candidates(base({ lot: lot({ u: 1168 }), deeds })).find((x) => x.key === "sold")!;
    expect(h.title).toBe("This building sold in May 2018 for $870 million, together with 14 other properties.");
    expect(h.href).toBe("#life");
  });
  test("not a part share, an old sale, or a co-op", () => {
    expect(keys(base({ deeds: { sales: [["2018-05-15", 600_000, 1, null]] } }))).not.toContain("sold");
    expect(keys(base({ deeds: { sales: [["2009-05-15", 870_000_000, 1, null]] } }))).not.toContain("sold");
    expect(keys(base({ lot: lot({ c: "D4" }), deeds }))).not.toContain("sold");
  });
});

test("the timeline: one home, and unit sales dated by the latest", () => {
  const t = lifeOf(
    lot(),
    { taxbreak: { year: 2014, programs: [["J-51", "", "J51", 2014, 2027, 1]], ends: 2027 } } as never,
    { units: { sold: 3635, last: "2026-10-01" } },
    false,
    2026,
  ).map((e) => e.text);
  expect(t.some((x) => x.includes("tied to 1 home."))).toBe(true);
  expect(t).toContain("The latest of 3,635 apartment sales here since 2003.");
});
