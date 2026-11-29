import { describe, expect, test } from "bun:test";
import { addressesIn, asksAboutAddress } from "../src/lib/addresses";
import { lotPlan } from "../src/lib/askLocal";

describe("address questions in the command line", () => {
  test("two addresses are two homes to compare, with or without a compare word", () => {
    const q = "compare 475 Tompkins Avenue with 1200 Bedford Ave";
    expect(addressesIn(q)).toEqual(["475 Tompkins Avenue", "1200 Bedford Ave"]);
    expect(asksAboutAddress(q)).toBe(true);
    expect(lotPlan(q, undefined)).toEqual({ addresses: ["475 Tompkins Avenue", "1200 Bedford Ave"] });
    for (const t of [
      "475 Tompkins Ave vs 1200 Bedford Ave",
      "475 Tompkins Ave or 1200 Bedford Ave?",
      "475 Tompkins Ave and 1200 Bedford Ave",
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
      "is 475 Tompkins Ave noisy?",
      "evictions at 30-12 31st Street in Astoria",
      "475 Tompkins Ave schools",
    ])
      expect(asksAboutAddress(t)).toBe(true);
  });
  test("a bare address stays with the address search", () => {
    for (const t of [
      "475 Tompkins Ave",
      "450 Grand St Brooklyn",
      "475 Tompkins Avenue, Brooklyn, NY 11216",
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
  const bins: Record<string, string> = { "475 Tompkins Avenue": "3053346", "1200 Bedford Ave": "3429199" };
  const tracts: Record<string, string> = { "475 Tompkins Avenue": "36047026900", "1200 Bedford Ave": "36047022700" };
  const shards: Record<string, Record<string, string>> = { "3053": { "346": "3018520001" }, "3429": { "199": "3019960035" } };
  const route = async (datasets: Record<string, unknown>) => {
    const { localRoute } = await import("../src/lib/askLocal");
    const real = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request) => {
      const u = input instanceof Request ? input.url : input.toString();
      const q = /\/api\/v1\/search\?q=(.*)$/.exec(u);
      if (q) { const a = decodeURIComponent(q[1]!); return Response.json({ data: [{ bin: bins[a], tract: tracts[a] }] }); }
      const s = /\/pub\/binbbl\/(\d{4})\.json$/.exec(u);
      return s && shards[s[1]!] ? Response.json(shards[s[1]!]) : new Response("", { status: 404 });
    }) as typeof fetch;
    try {
      const boot = { root: { datasets }, datasets: { binbbl: { profiles: "binbbl/" } } } as never;
      const r = await localRoute("compare 475 Tompkins Avenue with 1200 Bedford Ave", {
        search: { sel: [], focus: undefined }, boot, routes: { "/compare": {} }, signal: new AbortController().signal, onStep: () => {},
      });
      const href = r?.kind === "href" ? r.href : "";
      expect(href.startsWith("/compare?")).toBe(true);
      expect(new URLSearchParams(href.split("?")[1]).get("n")).toBe("475 Tompkins Avenue|1200 Bedford Ave");
      return new URLSearchParams(href.split("?")[1]).get("e");
    } finally {
      globalThis.fetch = real;
    }
  };
  test("with the building files: the two lots", async () => {
    expect(await route({ binbbl: { manifest: "binbbl/manifest.json" }, buildings: { manifest: "buildings/manifest.json" } })).toBe("lot:3018520001,lot:3019960035");
  });
  test("without them: each address's tract, so the comparison still has its area figures", async () => {
    expect(await route({ binbbl: { manifest: "binbbl/manifest.json" } })).toBe("tract:36047026900,tract:36047022700");
  });
});
