import { describe, expect, mock, test } from "bun:test";

// A bucket that counts its reads, and a data center cache in memory.
let gets = 0;
const bucket = {
  get: async (key: string) => {
    gets++;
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
const { immutablePub, serverPubFetch, setPubOrigin } = await import("../src/lib/pub.server");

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

  test("the root manifest always comes from R2", async () => {
    gets = 0;
    await serverPubFetch("manifest.json");
    await new Promise((r) => setTimeout(r, 0));
    await serverPubFetch("manifest.json");
    expect(gets).toBe(2);
  });
});
