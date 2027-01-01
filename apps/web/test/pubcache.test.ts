import { afterAll, describe, expect, mock, test } from "bun:test";
import { MANIFEST_SCHEMA_VERSION } from "@bludhaven/schema";

// A bucket that counts its reads, and a data center cache in memory.
const ROOT = { schema_version: MANIFEST_SCHEMA_VERSION, generated_at: "2026-12-12T00:00:00Z", datasets: {} };
let gets = 0;
const bucket = {
  get: async (key: string) => {
    gets++;
    if (key.includes("/absent/")) return null;
    const json = key === "pub/manifest.json" ? JSON.stringify(ROOT) : JSON.stringify({ key });
    const body = new TextEncoder().encode(json);
    return { size: body.byteLength, arrayBuffer: async () => body.buffer };
  },
};
void mock.module("cloudflare:workers", () => ({ env: { PUB: bucket } }));
const stored = new Map<string, Response>();
(globalThis as { caches?: unknown }).caches = {
  default: {
    match: async (k: string) => stored.get(k)?.clone(),
    put: async (k: string, r: Response) => void stored.set(k, r),
  },
};
const { edgeDerived, edgeDrawing, immutablePub, rootManifest, serverPubFetch, setPubOrigin } = await import("../src/lib/pub.server");

// The cache and origin are globals of the test process: other files must not read this fake cache.
afterAll(() => {
  setPubOrigin("");
  delete (globalThis as { caches?: unknown }).caches;
});

describe("published files on the server", () => {
  test("versioned files are immutable; the root manifest is not", () => {
    expect(immutablePub("manifests/geo/2026-11-30T0000Z-abc123.json")).toBe(true);
    expect(immutablePub("geo/places.ef940b4c.json")).toBe(true);
    expect(immutablePub("manifest.json")).toBe(false);
    expect(immutablePub("changelog.json")).toBe(false);
  });

  test("an immutable file is read from R2 once, then from the data center's cache", async () => {
    setPubOrigin("https://example.test");
    gets = 0;
    const path = "hpdopen/bf41058a/lots5/10097.json";
    expect(await (await serverPubFetch(path)).json()).toEqual({ key: `pub/${path}` });
    await new Promise((r) => setTimeout(r, 0));
    expect(await (await serverPubFetch(path)).json()).toEqual({ key: `pub/${path}` });
    expect(gets).toBe(1);
  });

  test("so is a file in a folder named by its content or its build", async () => {
    setPubOrigin("https://example.test");
    for (const path of ["sets/schools/areas.1a2b3c4d/12_9.json", "subwayfacts/areas.1a2b3c4d/12_9.json", "landlords/v-2026-12-31-mybm1zp4/7.json"]) {
      gets = 0;
      await serverPubFetch(path);
      await new Promise((r) => setTimeout(r, 0));
      await serverPubFetch(path);
      expect([path, gets]).toEqual([path, 1]);
    }
    expect(stored.get("https://example.test/__pub-cache/sets/schools/areas.1a2b3c4d/12_9.json")?.headers.get("cache-control")).toBe("public, max-age=2592000");
  });

  test("a file missing from a versioned folder is looked up in R2 once, then known missing", async () => {
    setPubOrigin("https://example.test");
    gets = 0;
    const path = "planned/64e8f5a7/absent/15_9.json";
    expect((await serverPubFetch(path)).status).toBe(404);
    await new Promise((r) => setTimeout(r, 0));
    expect((await serverPubFetch(path)).status).toBe(404);
    expect(gets).toBe(1);
  });

  test("a missing root-level file is not kept missing", async () => {
    gets = 0;
    await serverPubFetch("absent/changelog.json");
    await new Promise((r) => setTimeout(r, 0));
    await serverPubFetch("absent/changelog.json");
    expect(gets).toBe(2);
  });

  test("a drawing asked for twice while it is made is made once, then comes from the cache", async () => {
    setPubOrigin("https://example.test");
    let made = 0;
    const make = async () => {
      made++;
      await new Promise((r) => setTimeout(r, 5));
      return new Response("<svg/>", { headers: { "content-type": "image/svg+xml" } });
    };
    const key = "streetmap.svg?b=1009720001&v=4";
    const [a, b] = await Promise.all([edgeDrawing(key, make), edgeDrawing(key, make)]);
    expect([await a.text(), await b.text()]).toEqual(["<svg/>", "<svg/>"]);
    expect(a.headers.get("content-type")).toBe("image/svg+xml");
    await new Promise((r) => setTimeout(r, 0));
    expect(await (await edgeDrawing(key, make)).text()).toBe("<svg/>");
    expect(made).toBe(1);
  });

  test("a failed drawing is not kept", async () => {
    setPubOrigin("https://example.test");
    let made = 0;
    const make = async () => (made++, new Response("no", { status: 502 }));
    expect((await edgeDrawing("streetmap.svg?b=bad", make)).status).toBe(502);
    await new Promise((r) => setTimeout(r, 0));
    expect((await edgeDrawing("streetmap.svg?b=bad", make)).status).toBe(502);
    expect(made).toBe(2);
  });
});

describe("values every page shares", () => {
  // Every page reads the root; a fresh isolate used to wait ~100 ms on R2 for it before its first byte.
  test("the root manifest is read from R2 once a minute and shared with the data center's cache", async () => {
    setPubOrigin("https://example.test");
    gets = 0;
    const [a, b] = await Promise.all([serverPubFetch("manifest.json"), rootManifest()]);
    expect(await a.json()).toEqual(ROOT);
    expect(b.generated_at).toBe(ROOT.generated_at);
    await new Promise((r) => setTimeout(r, 0));
    expect((await rootManifest()).generated_at).toBe(ROOT.generated_at);
    expect(gets).toBe(1);
    const kept = stored.get("https://example.test/__pub-cache/manifest.json");
    expect(kept?.headers.get("cache-control")).toBe("public, max-age=60");
  });

  // /catalog's facts are made from ~450 manifests; a fresh isolate reads the kept copy instead.
  test("a derived value asked for twice while it is made is made once, then comes from the cache", async () => {
    setPubOrigin("https://example.test");
    let made = 0;
    const make = async () => {
      made++;
      await new Promise((r) => setTimeout(r, 5));
      return { hpd: { years: [2024, 2025] } };
    };
    const key = "catalog-facts/v1/2026-12-12T00:00:00Z";
    expect(await Promise.all([edgeDerived(key, make), edgeDerived(key, make)])).toEqual([{ hpd: { years: [2024, 2025] } }, { hpd: { years: [2024, 2025] } }]);
    await new Promise((r) => setTimeout(r, 0));
    expect(await edgeDerived(key, make)).toEqual({ hpd: { years: [2024, 2025] } });
    expect(made).toBe(1);
  });
});
