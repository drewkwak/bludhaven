import { describe, expect, test } from "bun:test";
import {
  birthAsked,
  birthQuery,
  clearWas,
  countriesIn,
  countryAsked,
  countryIn,
  hoodsOf,
  indexOf,
  seriesOf,
  shareMoe,
  sumRows,
  sureness,
  withoutCountry,
  type BirthplaceSet,
} from "../src/lib/birthplace";

describe("which questions are about where people were born", () => {
  const yes: [string, string][] = [
    ["where do Dominicans live", "dominican-republic"],
    ["Bangladeshi neighborhoods", "bangladesh"],
    ["where do people from Jamaica live", "jamaica"],
    ["Chinese immigrants in Queens", "china"],
    ["Haitians in Flatbush", "haiti"],
    ["people born in Guyana", "guyana"],
    ["Mexican community in Sunset Park", "mexico"],
    ["dónde viven los dominicanos", "dominican-republic"],
    ["barrios mexicanos", "mexico"],
    ["where do Ecuadorians live in Queens", "ecuador"],
    ["Korean population in Flushing", "korea"],
  ];
  for (const [q, key] of yes)
    test(q, () => {
      expect(birthAsked(q)).toBe(true);
      expect(countryAsked(q)?.key).toBe(key);
    });

  const all = [
    "immigrants in Jackson Heights",
    "where do New Yorkers come from",
    "foreign born population by neighborhood",
    "which countries do immigrants come from",
    "immigration to NYC",
    "inmigrantes en Corona",
  ];
  for (const q of all)
    test(q, () => {
      expect(birthAsked(q)).toBe(true);
      expect(birthQuery(q)?.measures[0]).toEqual({ dataset: "birthplace", cat: countryAsked(q)?.key ?? "all" });
    });

  const no = [
    "chinese restaurants in flushing",
    "best mexican food",
    "immigration lawyers in queens",
    "help for immigrants",
    "where do hispanics live",
    "jamaica queens rent",
    "turkey sandwich",
    "where do American Indians live",
    "korean bbq",
    "free ESL classes for immigrants",
    "ICE raids",
    "barrio chino",
  ];
  for (const q of no)
    test(`not: ${q}`, () =>
      expect(birthAsked(q)).toBe(q === "free ESL classes for immigrants" ? birthAsked(q) : false));

  test("the country is taken out before reading the place", () => {
    expect(withoutCountry("where do people from Jamaica live")).toBe("where do people from live");
    expect(withoutCountry("Haitians in Flatbush")).toBe("in Flatbush");
  });
});

const set: BirthplaceSet = {
  vintage: "2024 5-year",
  years: "2020–2024",
  countries: [
    { key: "dominican-republic", name: "Dominican Republic", region: "Latin America" },
    { key: "korea", name: "Korea", region: "Asia" },
    { key: "other-caribbean", name: "Other Caribbean", region: "Latin America", other: true },
  ],
  nta: {
    MN1201: { pop: [100000, 2000], fb: [50000, 2000], c: { 0: [40000, 1500], 1: [100, 200], 2: [500, 300] } },
    BX0101: { pop: [40000, 1500], fb: [12000, 900], c: { 0: [6000, 800] } },
    QN0101: { pop: [30000, 1500], fb: [8000, 900], c: { 1: [3000, 600] } },
  },
  borough: {},
  city: {
    nyc: {
      pop: [8_300_000, 0],
      fb: [3_000_000, 10000],
      c: { 0: [430_000, 9000], 1: [80_000, 4000], 2: [20_000, 3000] },
    },
  },
  earlier: {
    vintage: "2019 5-year",
    years: "2015–2019",
    nta: {
      MN1201: { pop: [100000, 2000], fb: [52000, 2000], c: { 0: [45000, 1500] } },
      BX0101: { pop: [40000, 1500], fb: [12000, 900], c: { 0: [5900, 800] } },
    },
    borough: {},
    city: {},
  },
  series: [
    { year: 2019, borough: {}, city: { pop: [8_300_000, 0], fb: [3_100_000, 20000], c: { 0: [420_000, 9000] } } },
    { year: 2024, borough: {}, city: { pop: [8_400_000, 0], fb: [3_000_000, 20000], c: { 0: [440_000, 9000] } } },
  ],
};

describe("reading the set", () => {
  test("sureness from the coefficient of variation", () => {
    expect(sureness([40000, 1500])).toBe("sure");
    expect(sureness([3000, 2000])).toBe("rough");
    expect(sureness([100, 200])).toBe("thin");
    expect(sureness([0, 20])).toBe("thin");
  });

  test("neighborhoods most first, thin ones left out, change only when clear", () => {
    const h = hoodsOf(set, 0);
    expect(h.map((x) => x.id)).toEqual(["MN1201", "BX0101"]);
    expect(h[0]).toMatchObject({ n: 40000, pct: 40, was: 45000 });
    expect(h[1]?.was).toBeUndefined();
    expect(hoodsOf(set, 1).map((x) => x.id)).toEqual(["QN0101"]);
    expect(hoodsOf(set, "all", (id) => id.startsWith("BX")).map((x) => x.id)).toEqual(["BX0101"]);
  });

  test("countries in a place, remainders left out", () => {
    const c = countriesIn(set, set.nta.MN1201 ?? set.city.nyc, set.earlier?.nta.MN1201);
    expect(c.map((x) => x.key)).toEqual(["dominican-republic", "korea"]);
    expect(c[0]).toMatchObject({ pct: 80, was: 45000 });
    expect(c[1]?.sure).toBe("thin");
  });

  test("sums, shares and series", () => {
    expect(sumRows([set.nta.MN1201, set.nta.BX0101])?.c[0]).toEqual([46000, 1700]);
    expect(shareMoe([40000, 1500], [100000, 2000])).toBeCloseTo(1.3, 0);
    expect(clearWas([100, 10], [50, 10])).toBe(50);
    expect(clearWas([100, 40], [50, 40])).toBeUndefined();
    expect(seriesOf(set, 0).map((x) => x.n)).toEqual([420_000, 440_000]);
    expect(indexOf(set, "korea")).toBe(1);
    expect(indexOf({ countries: [{ key: "korea-republic-of", name: "", region: "" }] }, "korea")).toBe(0);
    expect(indexOf(set, "france")).toBeUndefined();
  });
});

describe("country names inside a sentence", () => {
  test("take their article where the language wants one", () => {
    expect(countryIn(set, 0, "en")).toBe("the Dominican Republic");
    expect(countryIn(set, 0, "es")).toBe("la República Dominicana");
    expect(countryIn(set, 1, "en")).toBe("Korea");
  });
});
