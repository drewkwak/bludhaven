// The checkup's answer helpers: taps become household facts the rules read as answered.
import { describe, expect, test } from "bun:test";
import { answered, answerUrgent, answerYesNo, readAge, readAmount } from "../src/lib/benefits/answer";
import { nextQuestion, screen } from "../src/lib/benefits/engine";
import type { Household } from "../src/lib/benefits/facts";
import { AGENCY, APPLY, applyLink } from "../src/lib/benefits/links";
import { PROGRAMS } from "../src/lib/benefits/rules";

const family: Household = {
  people: [
    { rel: "self", age: 34 },
    { rel: "partner", age: 36 },
    { rel: "child", age: 3 },
    { rel: "child", age: 8 },
  ],
};

describe("answerYesNo", () => {
  test("no is written to everyone, so the fact reads as answered", () => {
    const h = answerYesNo(family, "pregnant", false);
    expect(h.people.every((p) => p.pregnant === false)).toBe(true);
    expect(answered(h)).toContain("pregnant");
  });

  test("yes lands on the person answering only", () => {
    const h = answerYesNo(family, "disability", true);
    expect(h.people.map((p) => p.disabled)).toEqual([true, false, false, false]);
  });

  test("married turns a partner into a spouse and back", () => {
    const wed = answerYesNo(family, "married", true);
    expect(wed.people[1]!.rel).toBe("spouse");
    expect(answerYesNo(wed, "married", false).people[1]!.rel).toBe("partner");
  });

  test("an empty household gets the person answering", () => {
    expect(answerYesNo({ people: [] }, "medicaid", true).people).toEqual([{ rel: "self", medicaid: true }]);
  });
});

describe("typed numbers", () => {
  test("amounts read with or without $ and commas", () => {
    expect(readAmount("$1,900")).toBe(1900);
    expect(readAmount("3100")).toBe(3100);
    expect(readAmount("")).toBeUndefined();
    expect(readAmount("abc")).toBeUndefined();
  });

  test("cents round to whole dollars, and a garbled number is unanswered", () => {
    expect(readAmount("$1,249.60")).toBe(1250);
    expect(readAmount("1.2.3")).toBeUndefined();
  });

  test("ages stay between 0 and 120", () => {
    expect(readAge("0")).toBe(0);
    expect(readAge("72")).toBe(72);
    expect(readAge("300")).toBeUndefined();
  });
});

describe("the checkup loop", () => {
  test("answered facts are never asked again", () => {
    const h = { ...family, totalMonthly: 3100 };
    const q = nextQuestion(screen(h), answered(h));
    expect(q).toBeDefined();
    expect(answered(h)).not.toContain(q!);
  });

  test("answering every question the engine asks ends the loop", () => {
    let h: Household = { people: [{ rel: "self", age: 40 }] };
    const asked: string[] = [];
    for (let i = 0; i < 20; i++) {
      const q = nextQuestion(screen(h), answered(h).concat(asked as never[]));
      if (!q) break;
      asked.push(q);
      if (q === "income") h = { ...h, totalMonthly: 2000 };
      else if (q === "earned") h = { ...h, totalIsEarned: true };
      else if (q === "housing") h = { ...h, housing: "rent" };
      else if (q === "rentKind") h = { ...h, rentKind: "market" };
      else if (q === "careCost") h = { ...h, careCost: 0 };
      else if (q === "urgent") h = answerUrgent(h, []);
      else if (q === "pregnant" || q === "disability" || q === "medicaid" || q === "unemployed" || q === "veteran")
        h = answerYesNo(h, q, false);
    }
    expect(nextQuestion(screen(h), answered(h).concat(asked as never[]))).toBeUndefined();
    expect(new Set(asked).size).toBe(asked.length);
  });
});

test("apply links point only at the city's benefits site", () => {
  const ids = new Set(PROGRAMS.map((p) => p.id));
  for (const [id, url] of Object.entries(APPLY)) {
    expect(ids.has(id as never)).toBe(true);
    expect(url).toMatch(/^https:\/\/access\.nyc\.gov\/programs\/[a-z0-9%A-F-]+\/$/);
  }
});

test("agency links are https on a government or program site, and never shadow an ACCESS NYC page", () => {
  const ids = new Set<string>(PROGRAMS.map((p) => p.id));
  const apply = new Map<string, string>(Object.entries(APPLY));
  for (const [id, { url }] of Object.entries(AGENCY)) {
    expect(ids.has(id)).toBe(true);
    expect(apply.get(id)).toBeUndefined();
    expect(url).toMatch(/^https:\/\/([a-z0-9-]+\.)*(nyc\.gov|ny\.gov|cityofnewyork\.us|va\.gov|mta\.info|ferry\.nyc|lyfenyc\.org|lifelinesupport\.org)\//);
  }
});

test("a Spanish page links ACCESS NYC's Spanish copy of each program page", () => {
  expect(applyLink("medicaid", "es")).toBe("https://access.nyc.gov/es/programs/medicaid/");
  expect(applyLink("medicaid", "en")).toBe("https://access.nyc.gov/programs/medicaid/");
  expect(applyLink("eitc", "es")).toBeUndefined();
});

test("the earned income credit's limit is sized by children, and says so", () => {
  const h: Household = { ...family, totalMonthly: 3100, totalIsEarned: true };
  const eitc = screen(h).find((r) => r.program.id === "eitc")!;
  expect(eitc.chance).toBe("likely");
  expect(eitc.why[0]).toMatchObject({ k: "under", of: "kids", size: 2 });
});
