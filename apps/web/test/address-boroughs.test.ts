import { afterEach, expect, test } from "bun:test";
import { boroughsOfAddress } from "../src/lib/building";

const real = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = real;
});

/** Our index holds Brooklyn's 444 Lexington Ave; the city's geocoder knows Manhattan's too (QA-85). */
const fake = (async (u: string | URL) => {
  const url = String(u);
  if (url.startsWith("/api/v1/search")) return Response.json({ data: [{ label: "444 Lexington Ave, Brooklyn 11221", house: "444", street: "LEXINGTON AVE", boro: 3, bin: "3050728" }] });
  const f = (house: string, street: string, borough: string, bbl: string) => ({ geometry: { coordinates: [0, 0] }, properties: { label: `${house} ${street}, ${borough}`, housenumber: house, street, borough, addendum: { pad: { bbl } } } });
  return Response.json({ features: [f("444", "LEXINGTON AVENUE", "Manhattan", "1013000001"), f("444", "LEXINGTON AVENUE", "Brooklyn", "3017890001"), f("440", "LEXINGTON AVENUE", "Manhattan", "1013000002")] });
}) as typeof fetch;

test("an address in two boroughs asks which, even when our index holds only one (QA-85)", async () => {
  globalThis.fetch = fake;
  expect(await boroughsOfAddress("444 Lexington Ave")).toEqual(["444 Lexington Ave, Brooklyn 11221", "444 Lexington Avenue, Manhattan"]);
});

test("a geocoder that is down leaves the index's answer alone", async () => {
  globalThis.fetch = (async (u: string | URL) => (String(u).startsWith("/api") ? fake(u) : Promise.reject(new Error("offline")))) as typeof fetch;
  expect(await boroughsOfAddress("444 Lexington Ave")).toEqual([]);
});
