import { describe, expect, test } from "bun:test";
import { addressesIn, asksAboutAddress } from "../src/lib/addresses";
import { lotPlan } from "../src/lib/askLocal";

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
