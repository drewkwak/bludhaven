import { afterEach, expect, test } from "bun:test";
import { boroughsOfAddress } from "../src/lib/building";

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
