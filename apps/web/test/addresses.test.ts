import { describe, expect, test, afterEach } from "bun:test";
import { addressesIn, asksAboutAddress } from "../src/lib/addresses";
import { lotPlan, addressTract, type LocalCtx } from "../src/lib/askLocal";
import { boroughsOfAddress } from "../src/lib/building";
import { addressChoice, addressWords } from "../src/lib/addressWords";
import { boroughList, boroughNamed, perBorough, sameAddress } from "../src/lib/addressMatch";
import { addressInPlace, inSeveralBoroughs } from "../src/lib/addressTail";
import type { Places } from "../src/lib/data";

describe("addresses", () => {
  describe("address questions in the command line", () => {
    test("two addresses are two homes to compare, with or without a compare word", () => {
      const q = "compare 350 5th Avenue with 1 Stuyvesant Oval";
      expect(addressesIn(q)).toEqual(["350 5th Avenue", "1 Stuyvesant Oval"]);
      expect(asksAboutAddress(q)).toBe(true);
      expect(lotPlan(q, undefined)).toEqual({ addresses: ["350 5th Avenue", "1 Stuyvesant Oval"] });
      for (const t of [
        "350 5th Ave vs 1 Stuyvesant Oval",
        "350 5th Ave or 1 Stuyvesant Oval?",
        "350 5th Ave and 1 Stuyvesant Oval",
        "Which is better, 30-12 31st St or 650 W 42nd St",
      ]) {
        expect(asksAboutAddress(t)).toBe(true);
        expect(lotPlan(t, undefined)).toEqual({ addresses: addressesIn(t) });
      }
    });
    test("one address with a question is a question", () => {
      for (const t of [
        "who owns 1 Broadway",
        "650 W 42nd St heat complaints",
        "is 350 5th Ave noisy?",
        "evictions at 30-12 31st Street in Astoria",
        "350 5th Ave schools",
      ])
        expect(asksAboutAddress(t)).toBe(true);
    });
    test("an oval is a street: Stuy Town's addresses read as addresses", () => {
      expect(addressesIn("is 1 Stuyvesant Oval a good building to rent in?")).toEqual(["1 Stuyvesant Oval"]);
    });
    test("a bare address stays with the address search", () => {
      for (const t of [
        "350 5th Ave",
        "450 Grand St Brooklyn",
        "350 5th Avenue, Brooklyn, NY 11216",
        "30-12 31st St Apt 3B",
        "120 Broadway, New York",
        "1 Broadway.",
      ])
        expect(asksAboutAddress(t)).toBe(false);
    });
    test("questions with no address are not address questions", () => {
      for (const t of [
        "median rent in Bushwick",
        "rent from 2019 to 2024 in Harlem",
        "311 complaints on Main St",
        "Astoria vs Long Island City",
      ])
        expect(asksAboutAddress(t)).toBe(false);
    });
  });

  describe("Ask opens two addresses side by side", () => {
    const bins: Record<string, string> = { "350 5th Avenue": "3053346", "1 Stuyvesant Oval": "3429199" };
    const tracts: Record<string, string> = { "350 5th Avenue": "36047026900", "1 Stuyvesant Oval": "36047022700" };
    const shards: Record<string, Record<string, string>> = { "3053": { "346": "1009720001" }, "3429": { "199": "3019960035" } };
    const route = async (datasets: Record<string, unknown>) => {
      const { localRoute } = await import("../src/lib/askLocal");
      const real = globalThis.fetch;
      globalThis.fetch = (async (input: string | URL | Request) => {
        const u = input instanceof Request ? input.url : input.toString();
        const q = /\/api\/v1\/search\?(?:v=\d+&)?q=(.*)$/.exec(u);
        if (q) { const a = decodeURIComponent(q[1]!); return Response.json({ data: [{ bin: bins[a], tract: tracts[a] }] }); }
        const s = /\/pub\/binbbl\/(\d{4})\.json$/.exec(u);
        return s && shards[s[1]!] ? Response.json(shards[s[1]!]) : new Response("", { status: 404 });
      }) as typeof fetch;
      try {
        const boot = { root: { datasets }, datasets: { binbbl: { profiles: "binbbl/" } } } as never;
        const r = await localRoute("compare 350 5th Avenue with 1 Stuyvesant Oval", {
          search: { sel: [], focus: undefined }, boot, routes: { "/compare": {} }, signal: new AbortController().signal, onStep: () => {},
        });
        const href = r?.kind === "href" ? r.href : "";
        expect(href.startsWith("/compare?")).toBe(true);
        expect(new URLSearchParams(href.split("?")[1]).get("n")).toBe("350 5th Avenue|1 Stuyvesant Oval");
        return new URLSearchParams(href.split("?")[1]).get("e");
      } finally {
        globalThis.fetch = real;
      }
    };
    test("with the building files: the two lots", async () => {
      expect(await route({ binbbl: { manifest: "binbbl/manifest.json" }, buildings: { manifest: "buildings/manifest.json" } })).toBe("lot:1009720001,lot:3019960035");
    });
    test("without them: each address's tract, so the comparison still has its area figures", async () => {
      expect(await route({ binbbl: { manifest: "binbbl/manifest.json" } })).toBe("tract:36047026900,tract:36047022700");
    });
  });

  test("a question already read as about the building on screen goes to it (QA-194)", () => {
    expect(lotPlan("will it flood here", "1009720001")).toBeUndefined();
    expect(lotPlan("will it flood here", "1009720001", true)).toEqual({ bbls: ["1009720001"] });
    expect(lotPlan("flooding at 350 5th Ave", "1009720001", true)).toEqual({ addresses: ["350 5th Ave"] });
  });

  test("on a building's page, a topic with no place of its own is about the building (QA-194)", async () => {
    const { aboutPage } = await import("../src/lib/aboutPage");
    const b = { ref: "bbl:1009720001", label: "1 Stuyvesant Oval" };
    for (const q of ["flood risk", "schools", "is it noisy", "who's the landlord", "will it flood here"]) expect(aboutPage(q, b, undefined)).toBe(true);
    for (const q of ["flood risk in Manhattan", "rats at 350 5th Ave", "noisiest neighborhoods in the city", "who is the mayor", "11211 rent"]) expect(aboutPage(q, b, undefined)).toBe(false);
    // On a ZIP's page only the words that say so ("here", "this area").
    expect(aboutPage("flood risk", { ref: "zip:11211", label: "11211" }, undefined)).toBe(false);
    expect(aboutPage("flood risk", null, undefined)).toBe(false);
  });
});

describe("address-boroughs", () => {
  const real = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = real;
  });
  const serve = (data: unknown[]) => {
    globalThis.fetch = (async () => new Response(JSON.stringify({ data }))) as unknown as typeof fetch;
  };
  const hit = (boro: number, label: string, street = "BROADWAY") => ({ house: "100", street, boro, label });

  test("the same number and street in two boroughs gives each borough's address (QA-85)", async () => {
    serve([
      hit(3, "100 Broadway, Brooklyn 11249"),
      hit(1, "100 Broadway, Manhattan 10006"),
      hit(1, "100 Broadway, Manhattan 10006"),
    ]);
    expect(await boroughsOfAddress("100 Broadway")).toEqual([
      "100 Broadway, Brooklyn 11249",
      "100 Broadway, Manhattan 10006",
    ]);
  });

  test("one borough, or a near-miss street elsewhere, is not a question", async () => {
    serve([
      hit(3, "350 5th Avenue, Brooklyn 11215", "5 AVENUE"),
      hit(5, "350 5th Street, Staten Island", "5 STREET"),
    ]);
    expect(await boroughsOfAddress("350 5th Ave")).toEqual([]);
    serve([]);
    expect(await boroughsOfAddress("1 Nowhere St")).toEqual([]);
  });

  /** Our index holds Brooklyn's 100 Broadway; the city's geocoder knows Manhattan's too (QA-85). */
  const fake = (async (u: string | URL) => {
    const url = String(u);
    if (url.startsWith("/api/v1/search")) return Response.json({ data: [{ label: "100 Broadway, Brooklyn 11249", house: "100", street: "BROADWAY", boro: 3, bin: "3050728" }] });
    const f = (house: string, street: string, borough: string, bbl: string) => ({ geometry: { coordinates: [0, 0] }, properties: { label: `${house} ${street}, ${borough}`, housenumber: house, street, borough, addendum: { pad: { bbl } } } });
    return Response.json({ features: [f("100", "BROADWAY", "Manhattan", "1013000001"), f("100", "BROADWAY", "Brooklyn", "3999990001"), f("98", "BROADWAY", "Manhattan", "1013000002")] });
  }) as typeof fetch;

  test("an address in two boroughs asks which, even when our index holds only one (QA-85)", async () => {
    globalThis.fetch = fake;
    expect(await boroughsOfAddress("100 Broadway")).toEqual(["100 Broadway, Brooklyn 11249", "100 Broadway, Manhattan"]);
  });

  test("a geocoder that is down leaves the index's answer alone", async () => {
    globalThis.fetch = (async (u: string | URL) => (String(u).startsWith("/api") ? fake(u) : Promise.reject(new Error("offline")))) as typeof fetch;
    expect(await boroughsOfAddress("100 Broadway")).toEqual([]);
  });
});

describe("address-choice", () => {
  test("an address choice reads the same whichever index it came from", () => {
    expect(addressChoice("350 5 Ave, Manhattan 10118")).toBe("350 5th Avenue, Manhattan");
    expect(addressChoice("350 5 AVENUE, Brooklyn, NY, USA", "Brooklyn")).toBe("350 5th Avenue, Brooklyn");
    expect(addressChoice("10 Richmond Ter, Staten Island 10301")).toBe("10 Richmond Terrace, Staten Island");
  });
});

describe("address-match", () => {
  test("a geocoder's fallback is not the typed address", () => {
    expect(sameAddress("123 Main St", "719", "MAIN STREET")).toBe(false);
    expect(sameAddress("1 Main St", "1", "MAIN STREET")).toBe(true);
    expect(sameAddress("1 Main St", "1", "MAIN STREET NORTH")).toBe(false);
    expect(sameAddress("135-20 39th Ave", "135-20", "39 AVENUE")).toBe(true);
    expect(sameAddress("123 Main St, Queens", "3612", "MAIN STREET")).toBe(false);
    expect(sameAddress("350 W 42nd St", "350", "WEST 42 STREET")).toBe(true);
  });

  test("the same address in several boroughs is asked about once per borough", () => {
    const c = [
      { borough: "Manhattan", n: 1 },
      { borough: "Brooklyn", n: 2 },
      { borough: "Manhattan", n: 3 },
    ];
    expect(perBorough(c).map((x) => x.n)).toEqual([1, 2]);
    expect(boroughList(["Manhattan", "Brooklyn"])).toBe("Manhattan and Brooklyn");
    expect(boroughList(["Queens", "Brooklyn", "Bronx"])).toBe("Queens, Brooklyn and the Bronx");
  });

  test("a borough named after the address narrows it", () => {
    expect(boroughNamed("1 Main St, Brooklyn")).toBe("Brooklyn");
    expect(boroughNamed("1 Main St")).toBeUndefined();
    expect(boroughNamed("100 Queens Blvd")).toBeUndefined();
  });

  test("a street typed without its kind is that street (QA-200)", () => {
    expect(sameAddress("1 Centre", "1", "CENTRE STREET")).toBe(true);
    expect(sameAddress("1 Centre", "1", "CENTRE")).toBe(true);
    expect(sameAddress("1 Centre", "2", "CENTRE STREET")).toBe(false);
    expect(sameAddress("1 Centre", "1", "EAST CENTRE STREET")).toBe(false);
  });
});

describe("address-tail", () => {
  const places = {
    tract: {},
    zip: {},
    borough: { "4": ["Queens", 0, 0] },
    nta: { QN1201: ["Jamaica", "Queens", -73.8, 40.7], MN0502: ["Midtown-Times Square", "Manhattan", -73.98, 40.75] },
  } as unknown as Places;

  describe("an address with its neighborhood after it", () => {
    test("is that address in the neighborhood's borough", () => {
      expect(addressInPlace("8911 merrick blvd jamaica", places)).toBe("8911 merrick blvd, Queens");
      expect(addressInPlace("8911 Merrick Blvd, Jamaica", places)).toBe("8911 Merrick Blvd, Queens");
    });
    test("a question after the address stays a question", () => {
      expect(addressInPlace("8911 merrick blvd rats", places)).toBeUndefined();
      expect(addressInPlace("rats near 8911 merrick blvd", places)).toBeUndefined();
      expect(addressInPlace("8911 merrick blvd", places)).toBeUndefined();
    });
  });

  test("the same number and street in two boroughs among the suggestions", () => {
    expect(inSeveralBoroughs(["89 E 42 St, Brooklyn 11203", "89 E 42 St, Manhattan 10017"])).toBe(true);
    expect(inSeveralBoroughs(["350 5 Ave, Manhattan 10118", "350 5 Ave, Manhattan 10118"])).toBe(false);
    expect(inSeveralBoroughs(["1 Centre St, Manhattan 10007"])).toBe(false);
  });
});

describe("address-tract", () => {
  const real = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = real;
  });
  const brooklyn = {
    label: "100 Broadway, Brooklyn 11249",
    house: "100",
    street: "BROADWAY",
    boro: 3,
    tract: "36047026500",
  };
  const manhattan = {
    label: "100 Broadway, Manhattan 10006",
    house: "100",
    street: "BROADWAY",
    boro: 1,
    tract: "36061009200",
  };
  const asked: string[] = [];
  const serve = () => {
    asked.length = 0;
    globalThis.fetch = (async (u: string | URL) => {
      const url = decodeURIComponent(String(u));
      asked.push(url);
      if (!url.startsWith("/api/v1/search")) return Promise.reject(new Error("offline"));
      return Response.json({ data: /manhattan/i.test(url) ? [manhattan] : [brooklyn, manhattan] });
    }) as typeof fetch;
  };
  const ctx = {
    boot: { root: { datasets: {} }, datasets: {} },
    signal: new AbortController().signal,
  } as unknown as LocalCtx;

  test("a borough in the question picks that borough's copy of the address (QA-200)", async () => {
    serve();
    expect(
      await addressTract("100 Broadway", "restaurants near 100 Broadway in Manhattan that failed inspection", ctx),
    ).toBe(manhattan.tract);
    expect(asked[0]).toContain("100 Broadway, Manhattan");
  });

  test("no borough and no building that stands out: ask which, not the index's first hit (QA-200)", async () => {
    serve();
    expect(
      await addressTract("100 Broadway", "any restaurants near 100 Broadway that failed their health inspection?", ctx),
    ).toEqual({ which: true });
  });

  test("an address in one borough is its tract", async () => {
    globalThis.fetch = (async () => Response.json({ data: [manhattan] })) as unknown as typeof fetch;
    expect(await addressTract("100 Broadway", "restaurants near 100 Broadway", ctx)).toBe(manhattan.tract);
  });
});

describe("address-words", () => {
  test("addresses read as people write them (QA-104)", () => {
    expect(addressWords("338 5 AVENUE")).toBe("338 5th Avenue");
    expect(addressWords("350 5th ave")).toBe("350 5th Avenue");
    expect(addressWords("e 14 st")).toBe("East 14th Street");
    expect(addressWords("1 STUYVESANT OVAL")).toBe("1 Stuyvesant Oval");
    expect(addressWords("1 City Point")).toBe("1 City Point");
    expect(addressWords("12-34 31 ST")).toBe("12-34 31st Street");
    expect(addressWords("100 W 112 St")).toBe("100 West 112th Street");
    expect(addressWords("100 Broadway")).toBe("100 Broadway");
    expect(addressWords("350 fifth avenue")).toBe("350 Fifth Avenue");
    expect(addressWords("2 E 2 ST")).toBe("2 East 2nd Street");
    expect(addressWords("11 W 13 STREET")).toBe("11 West 13th Street");
  });

  test("St before a name is Saint, St at the end is Street", () => {
    expect(addressWords("306 St James Pl")).toBe("306 Saint James Place");
    expect(addressWords("4 ST MARKS PL")).toBe("4 Saint Marks Place");
    expect(addressWords("800 St. Nicholas Ave")).toBe("800 Saint Nicholas Avenue");
    expect(addressWords("100 st johns pl")).toBe("100 Saint Johns Place");
    expect(addressWords("1 W 33 St")).toBe("1 West 33rd Street");
  });
});
