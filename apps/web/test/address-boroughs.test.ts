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
