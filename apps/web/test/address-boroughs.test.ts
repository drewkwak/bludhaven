import { afterEach, expect, test } from "bun:test";
import { boroughsOfAddress } from "../src/lib/building";

const real = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = real;
});
const serve = (data: unknown[]) => {
  globalThis.fetch = (async () => new Response(JSON.stringify({ data }))) as unknown as typeof fetch;
};
const hit = (boro: number, label: string, street = "LEXINGTON AVENUE") => ({ house: "444", street, boro, label });

test("the same number and street in two boroughs gives each borough's address (QA-85)", async () => {
  serve([
    hit(3, "444 Lexington Avenue, Brooklyn 11221"),
    hit(1, "444 Lexington Avenue, Manhattan 10017"),
    hit(1, "444 Lexington Avenue, Manhattan 10017"),
  ]);
  expect(await boroughsOfAddress("444 Lexington Ave")).toEqual([
    "444 Lexington Avenue, Brooklyn 11221",
    "444 Lexington Avenue, Manhattan 10017",
  ]);
});

test("one borough, or a near-miss street elsewhere, is not a question", async () => {
  serve([
    hit(3, "475 Tompkins Avenue, Brooklyn 11216", "TOMPKINS AVENUE"),
    hit(5, "475 Tompkins Place, Staten Island", "TOMPKINS PLACE"),
  ]);
  expect(await boroughsOfAddress("475 Tompkins Ave")).toEqual([]);
  serve([]);
  expect(await boroughsOfAddress("1 Nowhere St")).toEqual([]);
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
