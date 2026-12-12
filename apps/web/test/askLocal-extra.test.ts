import { describe, expect, test, afterEach } from "bun:test";
import type { Query } from "@bludhaven/schema";
import { addressAt, ownerOfName } from "../src/lib/addresses";
import { atTheAddress, restaurantQuery, inBoroughNamed, claimsLocal, contextNeed, lotPlan, missingNeed, withPlace, bblOfName, asksStreetNoise, placesHere, addressesIn, bikeLaneQuery, relateRentQuery, shareQuery, stabQuery, newHomesQuery, stabCountAsked } from "../src/lib/askLocal";
import { USEFUL } from "../evals/ask/useful";
import { CITY_SHAPES, closestShape, isShape, PLACE_SHAPES } from "../src/lib/askShapes";
import { hourNoiseQuestion } from "../src/lib/questions";
import { zipOnly } from "../src/lib/parse";
import { laneEffect } from "../src/lib/bikelanes";
import { percentRanks, relatePairs, rhoOf } from "../src/lib/relate";
import { pct, shareRows } from "../src/lib/share";
import { stabLosses, stabScope } from "../src/lib/stabilized";
import { lastFullYear, nightShare, percentBelow } from "../src/lib/nightNoise";

describe("at-address", () => {
  const none = { sel: [], focus: undefined };
  const tractOf = async (a: string) => (/100 broadway/i.test(a) ? "36061009000" : undefined);

  describe("a list asked at an address stays there (QA-192)", () => {
    test("failing restaurants near an address take its tract", async () => {
      const q = "any restaurants near 100 Broadway that failed their health inspection?";
      const out = await atTheAddress(q, restaurantQuery(q, none)!, tractOf);
      expect(out.entities).toEqual([{ kind: "tract", id: "36061009000" }]);
    });
    test("no address, an address not found, or a ranking stays as it was", async () => {
      const city = restaurantQuery("which restaurants failed inspection", none)!;
      expect((await atTheAddress("which restaurants failed inspection", city, tractOf)).entities).toEqual([
        { kind: "city", id: "nyc" },
      ]);
      const lost = "restaurants near 12 Nowhere St that failed";
      expect((await atTheAddress(lost, restaurantQuery(lost, none)!, tractOf)).entities[0]!.kind).toBe("city");
      const rank: Query = { ...city, op: "rank" };
      expect(await atTheAddress("rank near 100 Broadway", rank, tractOf)).toBe(rank);
    });
  });

  describe("the one address a question is asked at", () => {
    test("a full address, or a number and a street after near/at/by", () => {
      expect(addressAt("any restaurants near 100 Broadway that failed their health inspection?")).toBe("100 Broadway");
      expect(addressAt("failing restaurants near 350 5th Ave")).toBe("350 5th Ave");
      expect(addressAt("restaurants at 1 Wall that failed")).toBe("1 Wall");
    });
    test("counts, times and two addresses are not one address", () => {
      for (const q of [
        "restaurants within 5 blocks",
        "open at 9 pm near me",
        "failed in 2023 near me",
        "restaurants near 3 restaurants",
        "compare 350 5th Ave with 1 Stuyvesant Oval",
        "which restaurants failed",
      ])
        expect(addressAt(q)).toBeUndefined();
    });
  });

  describe("a question asked around an address (QA-198)", () => {
    test("the address and the question without it", async () => {
      const { nearAddress } = await import("../src/lib/addresses");
      expect(nearAddress("rat complaints near 350 5th Ave")).toEqual({ address: "350 5th Ave", rest: "rat complaints" });
      expect(nearAddress("is it noisy around 100 Broadway, Manhattan at night?")).toEqual({
        address: "100 Broadway",
        rest: "is it noisy at night?",
      });
      expect(nearAddress("crime near 100 Broadway")).toEqual({ address: "100 Broadway", rest: "crime" });
    });
    test("at an address, or an address alone, is not around it", async () => {
      const { nearAddress } = await import("../src/lib/addresses");
      for (const q of ["rats at 350 5th Ave", "350 5th Ave", "near 350 5th Ave", "rats near me"])
        expect(nearAddress(q)).toBeUndefined();
    });
  });

  describe("an address in two boroughs is asked about, not picked (QA-200)", () => {
    test("which borough, and a question back is left alone", async () => {
      const q = "failing restaurants near 100 Broadway";
      const which = await atTheAddress(q, restaurantQuery(q, { sel: [], focus: undefined })!, async () => ({
        which: true as const,
      }));
      expect(which.measures[0]).toMatchObject({ cat: "which" });
      expect(await atTheAddress(q, which, async () => "36061009000")).toBe(which);
    });
  });
});

describe("borough-named", () => {
  test("the borough typed after the address goes with it", () => {
    expect(inBoroughNamed("350 5th Ave", "is it safe at 350 5th Ave, Manhattan")).toBe("350 5th Ave, Manhattan");
    expect(inBoroughNamed("350 5th Ave", "who owns 350 5th Ave in Manhattan?")).toBe("350 5th Ave, Manhattan");
    expect(inBoroughNamed("1 Centre St", "who owns 1 Centre St, manhattan")).toBe("1 Centre St, manhattan");
  });
  test("an address that names its own borough or ZIP, or no borough typed, is left alone", () => {
    expect(inBoroughNamed("350 5th Ave, Manhattan", "who owns 350 5th Ave, Manhattan")).toBe("350 5th Ave, Manhattan");
    expect(inBoroughNamed("350 5th Ave 10118", "who owns 350 5th Ave 10118, Brooklyn")).toBe("350 5th Ave 10118");
    expect(inBoroughNamed("350 5th Ave", "who owns 350 5th Ave")).toBe("350 5th Ave");
    // A borough elsewhere in the question is not the address's.
    expect(inBoroughNamed("1 Centre St", "compare Brooklyn rents with 1 Centre St")).toBe("1 Centre St");
  });
});

describe("need", () => {
  const q = (n: number) => USEFUL.find((u) => u.n === n)!.q;
  const none = { search: { sel: [] as string[], focus: undefined } };

  describe("what Ask needs before it can answer", () => {
    test("a question about this building, with no building on screen, asks for one", () => {
      for (const u of USEFUL.filter((x) => x.ctx === "building")) expect(contextNeed(u.q, none), u.q).toBe("building");
      expect(contextNeed(q(5), { ...none, building: "1009720001" })).toBeUndefined();
      // An address in the question is the building.
      expect(contextNeed("evictions at 350 5th Ave", none)).toBeUndefined();
      // A number and a name ("1 City Point") is looked up in the address points; a name alone isn't an
      // address, so Ask asks for one (QA-84). A place by name is not a building.
      expect(contextNeed("is 1 City Point a good building to rent in?", none)).toBeUndefined();
      expect(lotPlan("is 1 City Point a good building to rent in?", undefined)).toEqual({ addresses: ["1 City Point"] });
      expect(contextNeed("is the Dakota a good building to rent in?", none)).toBe("building");
      expect(contextNeed("is 100 Broadway a good building to rent in?", none)).toBeUndefined();
      expect(contextNeed("is bushwick a good place to rent", none)).toBeUndefined();
    });

    test("a question about my neighborhood, with no place on screen, asks for one", () => {
      for (const n of [15, 25, 30, 46]) expect(contextNeed(q(n), none), q(n)).toBe("place");
      expect(contextNeed(q(25), { search: { sel: [], focus: "nta:BK0401" } })).toBeUndefined();
      // Questions that name their place, or ask citywide, need nothing.
      for (const n of [16, 17, 19, 21, 32, 41, 47]) expect(contextNeed(q(n), none), q(n)).toBeUndefined();
    });

    test("a question whose data isn't published says which set", () => {
      const staging: Record<string, unknown> = {
        rent: 1,
        acs: 1,
        nypd: 1,
        trees: 1,
        area: 1,
        intersections: 1,
        bikelanes: 1,
        collisions: 1,
        environment: 1,
        precincts: 1,
        dobbisjobs: 1,
        sales: 1,
        "housing-database-project-level": 1,
      };
      expect(missingNeed(q(36), staging)).toBe("missing-landlords");
      expect(missingNeed(q(37), staging)).toBe("missing-landlords");
      expect(missingNeed(q(38), staging)).toBe("missing-buildings");
      expect(missingNeed(q(39), staging)).toBe("missing-rentstab");
      expect(missingNeed(q(50), staging)).toBe("missing-standouts");
      expect(missingNeed(q(3), staging)).toBe("missing-buildings");
      // An address with no building data lands on the address (CommandLine), not on "not published".
      expect(missingNeed(q(1), staging)).toBeUndefined();
      for (const n of [20, 21, 22, 23, 24, 26, 27, 35, 42, 49]) expect(missingNeed(q(n), staging), q(n)).toBeUndefined();
    });

    test("the bar hands Ask every question a local route or a needed place answers", () => {
      const claimed = USEFUL.filter((u) => claimsLocal(u.q)).map((u) => u.n);
      for (const n of [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 25, 30, 35, 36, 37, 38, 39, 46, 49, 50])
        expect(claimed, q(n)).toContain(n);
      // A plain map question stays a map.
      expect(claimsLocal("rent in Astoria")).toBe(false);
      // A way judged between two places is answered for the neighborhoods at its ends (QA-303), not a citywide map.
      expect(claimsLocal("is it safe to walk from Grand Central to the Empire State Building at night?")).toBe(true);
      expect(claimsLocal("crime from 2020 to 2024")).toBe(false);
      expect(claimsLocal("film permits in brooklyn")).toBe(false);
    });

    test("a picked place takes the place of 'my neighborhood' or 'near me'", () => {
      expect(withPlace("Is crime going up in my neighborhood?", "Bushwick")).toBe("Is crime going up in Bushwick?");
      expect(withPlace("Restaurants that failed inspection near me", "Astoria")).toBe(
        "Restaurants that failed inspection near Astoria",
      );
      expect(withPlace("Tell me everything about this tract", "Bushwick")).toBe("Tell me everything about Bushwick");
      expect(withPlace("How noisy is it?", "Bushwick")).toBe("How noisy is it in Bushwick");
    });
  });

  test("a new address takes the place of the one that wasn't found", async () => {
    const { withAddress } = await import("../src/lib/askLocal");
    expect(withAddress("Is 123 Main St a good building to rent in?", "123 Main St, Queens")).toBe("Is 123 Main St, Queens a good building to rent in?");
    expect(withAddress("Has this building had heat complaints?", "350 5th Ave")).toBe("Has this building had heat complaints at 350 5th Ave");
  });
});

describe("owner-by-name", () => {
  const real = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = real;
  });

  test("the name in an owner question", () => {
    expect(ownerOfName("who is the landlord of Stuyvesant Town")).toBe("Stuyvesant Town");
    expect(ownerOfName("Who owns the Empire State Building?")).toBe("Empire State Building");
    for (const q of [
      "who owns it",
      "who owns 1 Broadway",
      "who owns the most buildings in Bushwick",
      "who runs this building",
    ])
      expect(ownerOfName(q)).toBeUndefined();
  });

  const venue = (label: string, bbl: string) => ({
    geometry: { coordinates: [0, 0] },
    properties: { label, addendum: { pad: { bbl } } },
  });
  test("a building by its name only when the city's geocoder knows a place by exactly that name", async () => {
    globalThis.fetch = (async () =>
      Response.json({
        features: [venue("STUYVESANT TOWN, New York, NY, USA", "1009720001")],
      })) as unknown as typeof fetch;
    expect(await bblOfName("Stuyvesant Town")).toBe("1009720001");
    globalThis.fetch = (async () =>
      Response.json({
        features: [venue("PARKCHESTER SCHOOL, Bronx, NY, USA", "2039460007")],
      })) as unknown as typeof fetch;
    expect(await bblOfName("Parkchester")).toBeUndefined();
  });
});

describe("street-noise", () => {
  test("'is my street noisy at night' asks which neighborhood, not which building (QA-127)", () => {
    const none = { search: { sel: [], focus: undefined } };
    expect(asksStreetNoise("is my street noisy at night")).toBe(true);
    expect(contextNeed("is my street noisy at night", none)).toBe("place");
    // A neighborhood on screen answers it; the bar doesn't ask.
    expect(
      contextNeed("is my street noisy at night", { search: { sel: ["nta:BK0401"], focus: undefined } }),
    ).toBeUndefined();
    expect(withPlace("is my street noisy at night", "Bushwick")).toBe("is Bushwick noisy at night");
    // Other questions about a street still ask for the building.
    expect(contextNeed("who owns my building", none)).toBe("building");
    expect(asksStreetNoise("is my street safe")).toBe(false);
  });

  test("'this block' at night is still the building on screen's", () => {
    expect(asksStreetNoise("How noisy is this block at night?")).toBe(false);
  });

  test("after an answer about Bushwick, 'my street' at night is Bushwick's (QA-127)", () => {
    const query = {
      op: "trend" as const,
      entities: [
        { kind: "nta" as const, id: "BK0401" },
        { kind: "nta" as const, id: "BK0402" },
      ],
      time: { kind: "series" as const },
      norm: { kind: "raw" as const },
      measures: [{ dataset: "noise311", cat: "night" }],
    };
    const after = { search: { sel: [], focus: undefined, query } };
    expect(placesHere(after.search).map((e) => e.id)).toEqual(["BK0401", "BK0402"]);
    expect(contextNeed("is my street noisy at night", after)).toBeUndefined();
    // A citywide answer on screen is no place.
    const city = { search: { sel: [], focus: undefined, query: { ...query, entities: [{ kind: "city" as const, id: "nyc" }] } } };
    expect(contextNeed("is my street noisy at night", city)).toBe("place");
  });

  test("a place in parts on screen ('nta:BK0401+BK0402') is read whole", () => {
    expect(placesHere({ sel: ["nta:BK0401+BK0402"], focus: undefined }).map((e) => e.id)).toEqual(["BK0401", "BK0402"]);
    expect(placesHere({ sel: [], focus: "nta:BK0401+BK0402" }).length).toBe(2);
  });

  test("the parts of a place selected together are read as here", () => {
    expect(placesHere({ sel: ["nta:BK0401", "nta:BK0402"], focus: undefined }).map((e) => e.id)).toEqual(["BK0401", "BK0402"]);
    expect(contextNeed("is my street noisy at night", { search: { sel: ["nta:BK0401", "nta:BK0402"], focus: undefined } })).toBeUndefined();
  });
});

describe("ask-shapes", () => {
  const local = (q: string) => claimsLocal(q) || hourNoiseQuestion(q);

  describe("the question shapes the app answers from its data", () => {
    test("every shape, filled in, is answered without the model", () => {
      for (const s of PLACE_SHAPES) expect(local(s.ask.replace("{place}", "Bushwick"))).toBe(true);
      for (const s of CITY_SHAPES) expect(local(s.ask)).toBe(true);
    });

    test("a messy question comes back as the closest shape", () => {
      expect(closestShape("is it sketchy around here after dark", "Bushwick")).toBe("is Bushwick safe");
      expect(closestShape("can I sleep with the windows open", "Astoria")).toBe("how noisy is Astoria at night");
      expect(closestShape("are there roaches", "Harlem")).toBe("are there rats in Harlem");
      expect(closestShape("where should a family move")).toBe("safest neighborhoods for families");
      expect(closestShape("what's the vibe", "Astoria")).toBe("what's unusual about Astoria");
      // Nothing points anywhere: no guess.
      expect(closestShape("what time is it")).toBeUndefined();
    });

    test("a filled-in shape is recognized, so it isn't rephrased again", () => {
      expect(isShape("is Bushwick safe")).toBe(true);
      expect(isShape("worst landlords in NYC")).toBe(true);
      expect(isShape("how safe is it")).toBe(false);
    });
  });

  test("the city's own name is not a topic (QA-173)", () => {
    expect(closestShape("who is the mayor of new york")).toBeUndefined();
    expect(closestShape("which parts of new york are gentrifying")).toBe("which neighborhoods are gentrifying");
  });
});

describe("firstRun", () => {
  describe("an address inside a sentence goes to the address", () => {
    test.each([
      ["is 350 5th avenue a good building to rent in?", "350 5th avenue"],
      ["who owns 350 5th ave brooklyn", "350 5th ave"],
      ["is 350 5th avenue brooklyn a good building", "350 5th avenue"],
    ])("%s", (q, a) => expect(addressesIn(q)).toEqual([a]));
    test("questions without an address stay with the parser", () => {
      for (const q of [
        "rent in astoria",
        "evictions in 2024",
        "rats in bushwick",
        "where did rent rise fastest since 2010",
      ])
        expect(addressesIn(q)).toEqual([]);
    });
  });

  describe("a ZIP code alone opens its page", () => {
    test.each([
      ["10001", "10001"],
      [" zip 10001 ", "10001"],
      ["ZIP code 10001", "10001"],
    ])("%s", (q, z) => expect(zipOnly(q)).toBe(z));
    test("a ZIP inside a question is not a ZIP page", () => {
      for (const q of ["rent in 10001", "10001 evictions", "1000", "100010"]) expect(zipOnly(q)).toBeUndefined();
    });
  });

  describe("the examples under the command line", () => {
    test("address examples are read as addresses, the rest are not", async () => {
      const { EXAMPLES } = await import("../src/lib/examples");
      const { looksLikeAddress } = await import("../src/lib/parse");
      for (const x of EXAMPLES) {
        const isAddress = looksLikeAddress(x.q) || addressesIn(x.q).length > 0;
        expect([x.q, isAddress]).toEqual([x.q, x.kind === "address" || x.kind === "sun"]);
      }
    });
    test("one example of each kind, and never more than eight rows with recent searches", async () => {
      const { EXAMPLES, exampleRows, MAX_ROWS } = await import("../src/lib/examples");
      expect(new Set(EXAMPLES.map((x) => x.kind)).size).toBe(EXAMPLES.length);
      const all = { help: {} };
      expect(exampleRows([], all).length).toBeLessThanOrEqual(MAX_ROWS);
      const rows = exampleRows(["a", "b", "c", "d", "Astoria"], all);
      expect(rows.length).toBeLessThanOrEqual(MAX_ROWS);
      expect(rows.filter((x) => x.kind === "recent").map((x) => x.q)).toEqual(["a", "b", "c"]);
      // An example just searched is not offered again under it.
      expect(exampleRows(["astoria"], all).filter((x) => x.q === "Astoria")).toHaveLength(0);
    });
  });

  describe("every example lands", () => {
    test("each example, in both languages and for a place in view, is on a golden search list and answered right", async () => {
      const { EXAMPLES, exampleRows } = await import("../src/lib/examples");
      const en: Record<string, string> = (await import("../evals/search/baseline.json")).default;
      const es: Record<string, string> = (await import("../evals/search/baseline.es.json")).default;
      const right = (floor: Record<string, string>, q: string) =>
        Object.entries(floor).some(([k, v]) => k.toLowerCase() === q.toLowerCase() && v === "right");
      const missed: string[] = [];
      const place = exampleRows([], {}, { name: "Greenpoint", building: false })[0]!;
      for (const x of [...EXAMPLES, { ...place, es: "¿Es seguro Greenpoint?" }]) {
        if (!right(en, x.q)) missed.push(x.q);
        if (x.es && !right(es, x.es)) missed.push(x.es);
      }
      expect(missed).toEqual([]);
    });
  });
});

describe("bikelanes", () => {
  const series = (f: (y: number) => number) => new Map(Array.from({ length: 12 }, (_, i) => [2012 + i, f(2012 + i)]));

  describe("laneEffect", () => {
    test("a drop after the lane counts only beyond the comparison group's drop", () => {
      const injured = new Map([
        ["T", series((y) => (y < 2017 ? 30 : 15))], // halves after its 2017 lane
        ["C1", series((y) => (y < 2017 ? 30 : 24))], // the city fell 20% anyway
        ["C2", series((y) => (y < 2017 ? 30 : 24))],
        ["small", series(() => 1)],
      ]);
      const lanes = { T: [[2017, 2.5, 0, 0, 0], [2012, 0.2, 1, 0, 0]], small: [[2017, 3, 0, 0, 0]] };
      const out = laneEffect(lanes, injured, { first: 2015, last: 2019 });
      expect(out.control).toBe(2);
      expect(out.rows.map((r) => r.id)).toEqual(["T"]);
      const t = out.rows[0]!;
      expect(t.year).toBe(2017);
      expect(t.km).toBe(2.5);
      expect(Math.round(t.chg)).toBe(-50);
      expect(Math.round(t.ctrlChg)).toBe(-20);
      expect(Math.round(t.diff)).toBe(-30);
      expect(out.better).toBe(1);
    });
  });

  test("bike lane questions", () => {
    expect(bikeLaneQuery("Does a new bike lane reduce crashes?")?.op).toBe("relate");
    expect(bikeLaneQuery("are protected lanes safer")).toBeDefined();
    // QA-26: "bike lanes" alone is about bike lanes (where they went), never Citi Bike trips.
    expect(bikeLaneQuery("bike lanes")?.measures[0]).toMatchObject({ dataset: "bikelanes" });
    expect(bikeLaneQuery("where are the bike lanes")).toBeDefined();
    expect(bikeLaneQuery("bike lanes and rent")).toBeUndefined();
  });

  test("bike lanes are not Citi Bike", async () => {
    const { DATASET_WORDS } = await import("../src/lib/parse");
    const ds = (q: string) => DATASET_WORDS.find(([re]) => re.test(` ${q} `))?.[1];
    expect(ds("bike lanes")).toBeUndefined();
    expect(ds("bike lane in astoria")).toBeUndefined();
    expect(ds("citi bike trips")).toBe("citibike");
    expect(ds("where can i rent bikes")).toBe("citibike");
  });

  test("with no comparison group there are no rows, never NaN", () => {
    const injured = new Map([["T", series((y) => (y < 2017 ? 30 : 15))], ["U", series(() => 20)]]);
    const lanes = { T: [[2017, 2.5, 0, 0, 0]], U: [[2016, 2, 0, 0, 0]] };
    const out = laneEffect(lanes, injured, { first: 2015, last: 2019 });
    expect(out.control).toBe(0);
    expect(out.rows).toEqual([]);
  });

  test("non-residential areas are neither treated nor compared", () => {
    const injured = new Map([["T", series((y) => (y < 2017 ? 30 : 15))], ["C", series(() => 30)], ["PARK", series(() => 0)]]);
    const out = laneEffect({ T: [[2017, 2.5, 0, 0, 0]] }, injured, { first: 2015, last: 2019, keep: (id) => id !== "PARK" });
    expect(out.control).toBe(1);
    expect(out.rows.every((r) => Number.isFinite(r.diff))).toBe(true);
  });

  test("install years written as strings read as years", () => {
    const injured = new Map([["T", series((y) => (y < 2017 ? 30 : 15))], ["C1", series(() => 30)], ["C2", series(() => 30)]]);
    const out = laneEffect({ T: [["2017", 2.5, 0, 0, 0]] }, injured, { first: 2015, last: 2019 });
    expect(out.rows.map((r) => [r.id, r.year, Math.round(r.diff)])).toEqual([["T", 2017, -50]]);
  });
});

describe("relate", () => {
  test("evictions against rent: a relate of the named count with rent", () => {
    const q = relateRentQuery("Do evictions track rent increases?");
    expect(q?.op).toBe("relate");
    expect(q?.measures.map((m) => ("dataset" in m ? m.dataset : ""))).toEqual(["evictions", "rent"]);
    expect(relateRentQuery("rent in Astoria")).toBeUndefined();
    expect(relateRentQuery("do evictions track anything")).toBeUndefined();
  });

  test("pairs keep residential neighborhoods with enough homes, per 1,000 homes", () => {
    const counts = new Map([
      ["BK0101", 50],
      ["BK0102", 5],
      ["QN8381", 90],
      ["MN0101", 30],
    ]);
    const homes = new Map([
      ["BK0101", 10000],
      ["BK0102", 300],
      ["QN8381", 2000],
      ["MN0101", 6000],
    ]);
    const rent = new Map([
      ["BK0101", 40],
      ["BK0102", 10],
      ["QN8381", 5],
      ["MN0101", Number.NaN],
    ]);
    expect(relatePairs(counts, homes, rent)).toEqual([{ id: "BK0101", a: 5, b: 40 }]);
  });

  test("ranks and the correlation behave", () => {
    expect(percentRanks([3, 1, 2])).toEqual([1, 0, 0.5]);
    const pairs = Array.from({ length: 10 }, (_, i) => ({ id: String(i), a: i, b: i * 2 }));
    expect(rhoOf(pairs)).toBeCloseTo(1);
  });
});

describe("share", () => {
  describe("shareRows", () => {
    test("ranks by the share of the asked parts, sums several parts, and drops small places", () => {
      const ids = ["a", "b", "c", "d"];
      const total = [1000, 400, 20, null];
      const poor = [50, 40, 10, 5];
      const dead = [50, 20, 0, 0];
      const rows = shareRows(ids, total, [poor, dead], 100);
      expect(rows.map((r) => r.id)).toEqual(["b", "a"]);
      expect(rows[0]).toEqual({ id: "b", share: 0.15, n: 60, total: 400 });
    });
    test("lowest first when asked", () => {
      expect(shareRows(["a", "b"], [100, 100], [[10, 30]], 1, "bottom").map((r) => r.id)).toEqual(["a", "b"]);
    });
    test("pct keeps a decimal under 10%", () => {
      expect(pct(0.053)).toBe("5.3%");
      expect(pct(0.153)).toBe("15%");
    });
  });

  describe("shareQuery", () => {
    test("dying trees are poor or dead (blank health), healthy trees are good", () => {
      expect(shareQuery("Where are street trees dying?")?.measures).toEqual([{ dataset: "share", cat: "trees" }, { dataset: "trees", cat: "poor" }, { dataset: "trees", cat: "unknown" }]);
      expect(shareQuery("healthiest trees in Queens")?.measures.slice(1)).toEqual([{ dataset: "trees", cat: "good" }]);
    });
    test("tree counts and my block are not shares", () => {
      expect(shareQuery("street trees in Forest Hills")).toBeUndefined();
      expect(shareQuery("are the trees on my block dying")).toBeUndefined();
    });
  });
});

describe("stabilized", () => {
  test("largest losses first, small places and gaps left out, gains at the end", () => {
    const rows = stabLosses(["a", "b", "c", "d", "e"], [1000, 500, 50, null, 300], [700, 100, 0, 10, 400]);
    expect(rows.map((r) => r.id)).toEqual(["b", "a", "e"]);
    expect(rows[0]).toEqual({ id: "b", first: 500, last: 100, lost: 400, share: 0.8 });
    expect(rows[2]!.lost).toBe(-100);
  });

  test("stabilized-loss questions, not this building's", () => {
    expect(stabQuery("Where are rent-stabilized units disappearing?")?.measures).toEqual([{ dataset: "rentstab", cat: "lost" }]);
    expect(stabQuery("which neighborhoods lost the most stabilized apartments")).toBeDefined();
    expect(stabQuery("is my apartment rent stabilized")).toBeUndefined();
  });

  test("new apartments, not affordable or this building", () => {
    expect(newHomesQuery("Where are new apartments being built?")?.measures).toEqual([{ dataset: "housing-database-project-level", cat: "net_units" }]);
    expect(newHomesQuery("which neighborhoods built the most new housing")).toBeDefined();
    expect(newHomesQuery("where is affordable housing being built")).toBeUndefined();
    expect(newHomesQuery("is there construction planned next door")).toBeUndefined();
  });

  test("stabilized counts: how many, for the city, a borough or a neighborhood", () => {
    expect(stabCountAsked("how many rent stabilized apartments are in the Bronx")).toBe(true);
    expect(stabCountAsked("number of rent-stabilized units in Harlem")).toBe(true);
    expect(stabCountAsked("how many rent stabilized apartments were lost")).toBe(false);
    expect(stabCountAsked("is my apartment rent stabilized")).toBe(false);
    expect(stabCountAsked("rent stabilized apartments in Harlem")).toBe(true);
    expect(stabCountAsked("is Stuy Town rent stabilized")).toBe(false);
    expect(stabCountAsked("are rent stabilized apartments in Bushwick cheaper")).toBe(false);
    const ids = ["BX0101", "BX0102", "MN0303", "BK0101"];
    expect(stabScope(ids, [{ kind: "borough", id: "36005" }])).toEqual(["BX0101", "BX0102"]);
    expect(stabScope(ids, [{ kind: "nta", id: "MN0303" }])).toEqual(["MN0303"]);
    expect(stabScope(ids, [{ kind: "city", id: "nyc" }])).toEqual(ids);
  });
});

describe("nightNoise", () => {
  test("night share leaves untimed complaints out", () => {
    expect(nightShare(30, 70)).toBe(0.3);
    expect(nightShare(0, 0)).toBeNull();
  });

  test("percent below", () => {
    expect(percentBelow([1, 2, 3, 4], 3.5)).toBe(75);
    expect(percentBelow([], 1)).toBe(0);
  });

  test("the last full year skips this year and a year to date", () => {
    expect(lastFullYear([2023, 2024, 2025, 2026], { "2026": "2026 to date" }, 2026)).toBe(2025);
    expect(lastFullYear([2023, 2024, 2025], { "2025": "2025 to date" }, 2027)).toBe(2024);
  });
});
