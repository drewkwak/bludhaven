// Ask's fixed lines follow the asking page's language, named by the x-page-lang header.
import { expect, test } from "bun:test";
import { REFUSALS } from "@bludhaven/schema";
import { askLocale, askWords, LIST_TAILS } from "../src/ask/words";

const req = (lang?: string) =>
  new Request("https://example.org/api/v1/ask", { method: "POST", headers: lang ? { "x-page-lang": lang } : {} });

test("the page's language comes from the header, and anything unknown reads English", () => {
  expect(askLocale(req("es"))).toBe("es");
  expect(askLocale(req())).toBe("en");
  expect(askLocale(req("xx"))).toBe("en");
});

test("every refusal has its words in every language", () => {
  for (const l of ["en", "es"] as const)
    for (const r of REFUSALS) expect(askWords(l).refusal[r].length).toBeGreaterThan(10);
  expect(askWords("es").refusal.outside_nyc).toBe("Ask solo cubre la ciudad de Nueva York.");
});

test("a limit line ends in a list tail in each language, so it can drop the promise of a list", () => {
  for (const l of ["en", "es"] as const) {
    const w = askWords(l);
    expect(LIST_TAILS.some((t) => w.limitTail(w.limit.day).endsWith(t))).toBe(true);
  }
});
