import { afterAll, describe, expect, mock, setSystemTime, test } from "bun:test";

// Precomputed place views (bun pipeline placeviews): the app serves one only when it was built by
// the same code from the data published now. The published files live in a map, read through the
// same R2 binding the app uses.
const files = new Map<string, string>();
const bucket = {
  get: async (key: string) => {
    const s = files.get(key);
    if (s == null) return null;
    const b = new TextEncoder().encode(s);
    return { size: b.byteLength, arrayBuffer: async () => b.buffer };
  },
};
void mock.module("cloudflare:workers", () => ({ env: { PUB: bucket } }));
const { precomputedPlace, PLACE_VIEW_INPUTS } = await import("../src/features/dossier/data.server");

const VIEW = { kind: "tract", id: "36047019500", name: "Tract 195" };
const versions = Object.fromEntries(
  PLACE_VIEW_INPUTS.map((ds, i) => [ds, `2026-11-29T0000Z-${String(i).padStart(6, "0")}`]),
);
const entry = (ds: string, v: string) => ({
  version: v,
  manifest: `manifests/${ds}/${v}.json`,
  refreshed_at: "2026-11-29T00:00:00.000Z",
});
let now = Date.parse("2026-11-29T12:00:00Z");

/** Publish a root and a placeviews manifest; the root is cached a minute, so time moves past it. */
function publish(rootVersions: Record<string, string>, built: Record<string, string | null>, n: number) {
  const pv = `2026-11-29T1200Z-00000${n}`;
  const datasets = {
    ...Object.fromEntries(Object.entries(rootVersions).map(([ds, v]) => [ds, entry(ds, v)])),
    placeviews: entry("placeviews", pv),
  };
  files.set(
    "pub/manifest.json",
    JSON.stringify({ schema_version: 1, generated_at: new Date(now).toISOString(), datasets }),
  );
  files.set(
    `pub/manifests/placeviews/${pv}.json`,
    JSON.stringify({
      schema_version: 1,
      dataset: "placeviews",
      version: pv,
      refreshed_at: "2026-11-29T12:00:00.000Z",
      source_updated_at: {},
      watermark: null,
      inputs: {},
      years: {},
      breaks: {},
      cubes: {},
      profiles: `profiles/placeviews/v${n}/`,
      headline: { code: "abc", inputs: built, counts: { tract: 1 } },
      changes: { kind: "publish", summary: "test" },
    }),
  );
  files.set(`pub/profiles/placeviews/v${n}/tract/36047019500.json`, JSON.stringify(VIEW));
  now += 120_000;
  setSystemTime(new Date(now));
}

afterAll(() => setSystemTime());

describe("precomputed place views", () => {
  test("served when the code and every input match", async () => {
    publish(versions, versions, 1);
    expect(await precomputedPlace("tract", "36047019500", "abc")).toEqual(VIEW as never);
  });

  test("not served when the app was built from other code, or without a code", async () => {
    expect(await precomputedPlace("tract", "36047019500", "other")).toBeUndefined();
    expect(await precomputedPlace("tract", "36047019500", undefined)).toBeUndefined();
  });

  test("not served for a place the build did not write", async () => {
    expect(await precomputedPlace("tract", "36047019600", "abc")).toBeUndefined();
    expect(await precomputedPlace("tract", "../../manifest", "abc")).toBeUndefined();
  });

  test("not served once an input dataset has been republished", async () => {
    publish({ ...versions, hpd: "2026-11-29T1300Z-ffffff" }, versions, 2);
    expect(await precomputedPlace("tract", "36047019500", "abc")).toBeUndefined();
  });

  test("an input that was missing must still be missing", async () => {
    const { standouts: _, ...without } = versions;
    publish(versions, { ...without, standouts: null }, 3);
    expect(await precomputedPlace("tract", "36047019500", "abc")).toBeUndefined();
    publish(without, { ...without, standouts: null }, 4);
    expect(await precomputedPlace("tract", "36047019500", "abc")).toEqual(VIEW as never);
  });
});
