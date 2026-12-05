import { describe, expect, mock, test } from "bun:test";

// A bucket that counts its reads, and a data center cache in memory.
let gets = 0;
const bucket = {
  get: async (key: string) => {
    gets++;
    if (key.includes("/absent/")) return null;
    const body = new TextEncoder().encode(JSON.stringify({ key }));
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
const { edgeDrawing, immutablePub, serverPubFetch, setPubOrigin } = await import("../src/lib/pub.server");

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

  test("the root manifest always comes from R2", async () => {
    gets = 0;
    await serverPubFetch("manifest.json");
    await new Promise((r) => setTimeout(r, 0));
    await serverPubFetch("manifest.json");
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
