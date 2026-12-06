// Each language's copy of a written study (ADR 0037) must be the English study in other words: the same
// shape, the same figures and links, and every number the English sentence states.
import { describe, expect, test } from "bun:test";
import { STUDIES, studyCopies, studyOf } from "../src/features/studies/data.server";
import { CARD_WORDS } from "../src/features/studies/cardWords";
import { ALL_STUDY_CARDS } from "../src/features/studies/cards";
import { locales } from "../src/paraglide/runtime.js";

/** Strings that are data, not words: they must match the English exactly (numbers always must). */
const SAME = new Set(["kind", "slug", "approved", "date", "href", "unit", "src", "id"]);
/** "1,234", "4.5", "2005": each number a sentence states, without the words around it. */
const numbers = (s: string): string[] => s.match(/\d+(?:[.,]\d+)*/g) ?? [];
const holes = (s: string): string[] => s.match(/\{\w+\}/g) ?? [];

function same(en: unknown, xx: unknown, path: string, out: string[]) {
  if (typeof en === "string") {
    if (typeof xx !== "string") return void out.push(`${path}: not a string`);
    const key = path.split(".").pop()!;
    if (SAME.has(key)) {
      if (en !== xx) out.push(`${path}: changed (${xx})`);
      return;
    }
    for (const n of numbers(en)) if (!numbers(xx).includes(n)) out.push(`${path}: lost ${n}`);
    for (const h of holes(en)) if (!xx.includes(h)) out.push(`${path}: lost ${h}`);
    return;
  }
  if (Array.isArray(en)) {
    if (!Array.isArray(xx) || xx.length !== en.length) return void out.push(`${path}: length`);
    en.forEach((v, i) => same(v, xx[i], `${path}.${i}`, out));
    return;
  }
  if (en && typeof en === "object") {
    if (!xx || typeof xx !== "object") return void out.push(`${path}: not an object`);
    const a = Object.keys(en).sort().join();
    const b = Object.keys(xx).sort().join();
    if (a !== b) out.push(`${path}: keys ${a} vs ${b}`);
    for (const [k, v] of Object.entries(en)) same(v, (xx as Record<string, unknown>)[k], `${path}.${k}`, out);
    return;
  }
  if (en !== xx) out.push(`${path}: ${String(en)} vs ${String(xx)}`);
}

describe("study copies", () => {
  for (const lang of locales.filter((l) => l !== "en")) {
    test(`${lang}: each copy matches its English study`, () => {
      const copies = studyCopies(lang);
      expect(new Set(copies.map((s) => s.slug)).size).toBe(copies.length);
      for (const xx of copies) {
        const en = STUDIES.find((s) => s.slug === xx.slug);
        expect(en).toBeDefined();
        const out: string[] = [];
        same(en, xx, xx.slug, out);
        expect(out).toEqual([]);
      }
    });
    test(`${lang}: every approved study has a copy`, () => {
      const have = new Set(studyCopies(lang).map((s) => s.slug));
      expect(STUDIES.filter((s) => s.approved && !have.has(s.slug)).map((s) => s.slug)).toEqual([]);
    });
    test(`${lang}: a study with no copy is shown in English`, () => {
      const missing = STUDIES.find((s) => !studyCopies(lang).some((c) => c.slug === s.slug))!;
      expect(studyOf(missing.slug, lang)).toBe(missing);
      for (const c of studyCopies(lang)) expect(studyOf(c.slug, lang)).toBe(c);
    });
  }
  test("the check catches a lost number and a changed link", () => {
    const out: string[] = [];
    same({ a: "1,234 homes in 2005", href: "/b/1" }, { a: "1.234 viviendas en 2005", href: "/b/2" }, "x", out);
    expect(out).toEqual(["x.a: lost 1,234", "x.href: changed (/b/2)"]);
  });
  test("every listed card has words in each language", () => {
    expect(Object.keys(CARD_WORDS).sort()).toEqual(ALL_STUDY_CARDS.map((c) => c.slug).sort());
  });
});
