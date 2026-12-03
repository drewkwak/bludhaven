import { beforeAll, expect, test } from "bun:test";
import { inLanguage, phrasebookFor, readerWords } from "../src/lib/lang";
import { normalize } from "../src/lib/lang/phrasebook";

beforeAll(() => phrasebookFor("es"));

test("normalize drops accents, Spanish marks and case", () => {
  expect(normalize("¿Es SEGURO Bushwick?")).toBe("es seguro bushwick");
});

test("English searches pass through untouched", async () => {
  expect(await readerWords("Is Bushwick safe?", "en")).toBe("Is Bushwick safe?");
});

test.each([
  ["¿Es seguro Bushwick?", "is bushwick safe"],
  ["¿Es Astoria un buen lugar para vivir?", "is astoria a good place to live"],
  ["¿Cuántos desalojos hay en 350 5th Ave?", "how many evictions at 350 5th ave"],
  ["quejas de ruido en Astoria", "noise complaints in astoria"],
  ["Ratas cerca de 350 5th Ave", "rats near 350 5th ave"],
  ["¿Está funcionando el tren L?", "is the l train running"],
  // "mí" loses its accent in normalize; a "mi" that ends the search has no noun, so it is "me".
  ["ayuda gratis cerca de mí", "free help near me"],
  ["baños cerca de mí", "restrooms near me"],
  ["mi edificio", "my building"],
  // "seguro" before a kind of insurance is insurance, not "safe".
  ["seguro médico", "health insurance"],
  ["seguro de inquilino", "renters insurance"],
  ["¿Es seguro Bushwick?", "is bushwick safe"],
  // A five-digit number after "en" is a ZIP, not a house number; a street address still is one.
  ["renta en 11211", "rent in 11211"],
  ["ratas en 350 5th Ave", "rats at 350 5th ave"],
  // Place names said in Spanish keep their words, so the reader's aliases can place them.
  ["¿Es seguro El Barrio?", "is el barrio safe"],
  ["renta en el barrio chino", "rent in the barrio chino"],
])("reads %p as %p", async (es, en) => {
  expect(await readerWords(es, "es")).toBe(en);
});

test("a place name and an address keep their words", async () => {
  expect(await readerWords("Bed-Stuy", "es")).toBe("bed-stuy");
  expect(await readerWords("350 5th Ave", "es")).toBe("350 5th ave");
});

test("Try suggestions are written back in Spanish", () => {
  expect(inLanguage("noise complaints in Astoria", "es")).toBe("quejas de ruido en Astoria");
  expect(inLanguage("noise complaints in Astoria", "en")).toBe("noise complaints in Astoria");
});

test("a follow-up's clauses stay apart, so the next turn replaces the last one", async () => {
  expect(await readerWords("ratas en Bushwick, en 2019", "es")).toBe("rats in bushwick, in 2019");
  // Read again, as a follow-up fired as a search is, it is unchanged.
  expect(await readerWords("rats in bushwick, in 2019", "es")).toBe("rats in bushwick, in 2019");
});
