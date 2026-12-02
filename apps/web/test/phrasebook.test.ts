import { expect, test } from "bun:test";
import { inLanguage, readerWords } from "../src/lib/lang";
import { normalize } from "../src/lib/lang/phrasebook";

test("normalize drops accents, Spanish marks and case", () => {
  expect(normalize("¿Es SEGURO Bushwick?")).toBe("es seguro bushwick");
});

test("English searches pass through untouched", () => {
  expect(readerWords("Is Bushwick safe?", "en")).toBe("Is Bushwick safe?");
});

test.each([
  ["¿Es seguro Bushwick?", "is bushwick safe"],
  ["¿Es Astoria un buen lugar para vivir?", "is astoria a good place to live"],
  ["¿Cuántos desalojos hay en 350 5th Ave?", "how many evictions at 350 5th ave"],
  ["quejas de ruido en Astoria", "noise complaints in astoria"],
  ["Ratas cerca de 350 5th Ave", "rats near 350 5th ave"],
  ["¿Está funcionando el tren L?", "is the l train running"],
])("reads %p as %p", (es, en) => {
  expect(readerWords(es, "es")).toBe(en);
});

test("a place name and an address keep their words", () => {
  expect(readerWords("Bed-Stuy", "es")).toBe("bed-stuy");
  expect(readerWords("350 5th Ave", "es")).toBe("350 5th ave");
});

test("Try suggestions are written back in Spanish", () => {
  expect(inLanguage("noise complaints in Astoria", "es")).toBe("quejas de ruido en Astoria");
  expect(inLanguage("noise complaints in Astoria", "en")).toBe("noise complaints in Astoria");
});
