import { afterEach, expect, test } from "bun:test";
import { judgedCompare, localRoute, type LocalCtx } from "../src/lib/askLocal";

// A judgment asked of two places ("is Bushwick vs Greenpoint safe", or the follow-up "compare to
// Greenpoint") opens the side by side on that judgment's measures, and a "where" turn after a
// judgment maps its measure by tract inside the place (QA-282, QA-283). Served from a stub bucket.
const real = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = real;
});
const places = {
  tract: {
    "36047000100": ["Census tract 1", "BK0401", "Brooklyn", -73.92, 40.7],
    "36047000200": ["Census tract 2", "BK0101", "Brooklyn", -73.95, 40.73],
  },
  nta: {
    BK0101: ["Greenpoint", "Brooklyn", -73.95, 40.73],
    BK0401: ["Bushwick (West)", "Brooklyn", -73.93, 40.7],
    BK0402: ["Bushwick (East)", "Brooklyn", -73.91, 40.69],
    MN1001: ["Harlem (South)", "Manhattan", -73.95, 40.81],
  },
  borough: { "36047": ["Brooklyn", -73.95, 40.65], "36061": ["Manhattan", -73.97, 40.78] },
  zip: {},
};
const files: Record<string, unknown> = { "geo/places.json": places };
const serve = () => {
  globalThis.fetch = (async (u: string | URL) => {
    const m = /\/pub\/(.*)$/.exec(String(u));
    const body = m ? files[m[1]!] : undefined;
    return body ? Response.json(body) : new Response("", { status: 404 });
  }) as typeof fetch;
};
const ds = (name: string) => ({ version: "v", manifest: `manifests/${name}.json` });
const ctx = {
  boot: {
    root: {
      datasets: {
        geo: ds("geo"),
        around: ds("around"),
        acs: ds("acs"),
        nypd: ds("nypd"),
        shootings: ds("shootings"),
        collisions: ds("collisions"),
        rodents: ds("rodents"),
        subwayfacts: ds("subwayfacts"),
        rent: ds("rent"),
        evictions: ds("evictions"),
        "311x": ds("311x"),
        hpd: ds("hpd"),
      },
    },
    datasets: { geo: { files: { places: "geo/places.json" } } },
  },
  search: { sel: [], focus: undefined, query: undefined },
  routes: {},
  signal: new AbortController().signal,
  onStep: () => {},
} as unknown as LocalCtx;
const measures = (r: Awaited<ReturnType<typeof localRoute>>) =>
  r?.kind === "query"
    ? r.query.measures.map((m) => ("dataset" in m ? `${m.dataset}${m.cat ? `.${m.cat}` : ""}` : m.preset))
    : undefined;
const entities = (r: Awaited<ReturnType<typeof localRoute>>) =>
  r?.kind === "query" ? r.query.entities.map((e) => e.id) : undefined;

test("a judgment asked of two places is the side by side on its measures", async () => {
  serve();
  for (const q of [
    "is Bushwick vs Greenpoint safe",
    "is Bushwick safer than Greenpoint",
    "crime in Bushwick vs Greenpoint",
  ]) {
    const r = await localRoute(q, ctx);
    expect(r?.kind).toBe("query");
    expect(measures(r)).toEqual(["nypd.felony", "shootings", "collisions.pedestrians_injured"]);
    expect(entities(r)).toEqual(["BK0401", "BK0402", "BK0101"]);
  }
  expect(measures(await localRoute("rats in Bushwick vs Greenpoint", ctx))).toEqual([
    "rodents.failed-for-rat-activity",
  ]);
  // With no judgment, every renter measure, as before.
  expect(measures(await localRoute("Bushwick vs Greenpoint", ctx))).toEqual(["all"]);
});

test("a comparative on price is the side by side, which leads with rent", async () => {
  serve();
  for (const q of ["is Greenpoint cheaper than Harlem", "is Greenpoint more expensive than Harlem"])
    expect(measures(await localRoute(q, ctx))).toEqual(["all"]);
  // A comparative with no judgment the app can read stays the models'.
  expect(await localRoute("is Harlem bigger than Greenpoint", ctx)).toBeUndefined();
});

test('a "where" turn after a judgment maps its measure by tract inside the place', async () => {
  serve();
  const r = await localRoute("is Bushwick safe, where exactly", ctx);
  expect(r?.kind).toBe("href");
  const u = new URL(r?.kind === "href" ? r.href : "", "http://x");
  expect(u.searchParams.get("focus")).toBe("nta:BK0401+BK0402");
  expect(u.searchParams.get("level")).toBe("tract");
  expect(u.searchParams.get("layers")).toBe("nypd,boro");
  expect(u.searchParams.get("cat")).toBe("felony");
  expect(u.searchParams.get("q")).toBe("is Bushwick safe, where exactly");
});

test('a "where" turn after a side by side maps its first measure across the places', async () => {
  serve();
  const r = await localRoute("is Bushwick vs Greenpoint safe, where exactly", ctx);
  const u = new URL(r?.kind === "href" ? r.href : "/", "http://x");
  expect(u.searchParams.get("focus")).toBe("nta:BK0401+BK0402+BK0101");
  expect(u.searchParams.get("layers")).toBe("nypd,boro");
});

test("a judgment compared goes to the built-in answers, not the plain map compare", () => {
  for (const q of [
    "is Bushwick safer than Greenpoint",
    "crime in Bushwick vs Greenpoint",
    "rats in Astoria vs Bushwick",
    "is Harlem noisier than Astoria",
  ])
    expect(judgedCompare(q)).toBe(true);
  for (const q of [
    "Bushwick vs Greenpoint",
    "rent in Bushwick vs Greenpoint",
    "is crime going up in Bushwick vs Greenpoint",
    "is Bushwick safe",
  ])
    expect(judgedCompare(q)).toBe(false);
});

test("safety asked of a walk is the judgment for the neighborhoods it runs through, not a trip (QA-303)", async () => {
  serve();
  const r = await localRoute("is it safe to walk from Bushwick to Greenpoint at night?", ctx);
  expect(r?.kind).toBe("query");
  expect(measures(r)).toEqual(["nypd.felony", "shootings", "collisions.pedestrians_injured"]);
  expect(entities(r)).toEqual(expect.arrayContaining(["BK0401", "BK0101"]));
});

test("several judgments named are each a row, rent kept first when named first (QA-332)", async () => {
  serve();
  const r = await localRoute("Greenpoint vs Harlem for rent and safety", ctx);
  expect(r?.kind).toBe("query");
  expect(measures(r)).toEqual(["rent", "nypd.felony", "shootings", "collisions.pedestrians_injured"]);
  expect(entities(r)).toEqual(["BK0101", "MN1001"]);
  expect(measures(await localRoute("Bushwick vs Greenpoint: rats, then safety", ctx))?.slice(0, 2)).toEqual([
    "rodents.failed-for-rat-activity",
    "nypd.felony",
  ]);
  // Rent alone stays with the rent compare, not this view.
  expect(measures(await localRoute("rent in Bushwick vs Greenpoint", ctx)) ?? []).not.toContain("nypd.felony");
});

test("housing measures named in a compare are rows too, and one alone is the side by side (QA-490, QA-491)", async () => {
  serve();
  const r = await localRoute("compare the Bronx and Brooklyn on evictions and heat", ctx);
  expect(measures(r)).toEqual(["evictions", "311x.heat-hot-water"]);
  expect(entities(r)).toEqual(["36005", "36047"]);
  const one = await localRoute("Bronx vs Brooklyn evictions", ctx);
  expect(measures(one)).toEqual(["evictions"]);
  expect(entities(one)).toEqual(["36005", "36047"]);
  expect(measures(await localRoute("Bushwick vs Greenpoint: rats and housing violations", ctx))).toEqual(["rodents.failed-for-rat-activity", "hpd"]);
});

test("two boroughs set against each other are a compare, one borough is not", async () => {
  const { boroughsCompared } = await import("../src/features/search/route");
  expect(boroughsCompared("Bronx vs Brooklyn evictions")).toBe(true);
  expect(boroughsCompared("compare the Bronx and Brooklyn on evictions and heat")).toBe(true);
  expect(boroughsCompared("evictions in the Bronx")).toBe(false);
  expect(boroughsCompared("rats in Brooklyn and Queens")).toBe(false);
});
