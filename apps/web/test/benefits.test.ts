import { describe, expect, test } from "bun:test";
import type { Fact, Household } from "../src/lib/benefits/facts";
import { nextQuestion, screen } from "../src/lib/benefits/engine";
import { limitFor, monthlyIncome, PROGRAMS, SNAP_150, type ProgramId } from "../src/lib/benefits/rules";
import { answered, answerYesNo, readAge, readAmount } from "../src/lib/benefits/answer";
import { APPLY, applyLink } from "../src/lib/benefits/links";
import { benefitsAsked } from "../src/lib/benefits/asked";
import { helpKindsOf } from "../src/lib/helpAsk";

describe("benefits", () => {
  const chances = (h: Household) =>
    Object.fromEntries(screen(h).map((r) => [r.program.id, r.chance])) as Record<ProgramId, string>;

  // Two working parents, kids of 8 and 3, $3,100 a month from work, market-rate rent.
  const family: Household = {
    people: [
      { rel: "self", age: 34, incomes: [{ kind: "wages", monthly: 1430 }] },
      { rel: "spouse", age: 36, incomes: [{ kind: "wages", monthly: 1670 }] },
      { rel: "child", age: 8, incomes: [] },
      { rel: "child", age: 3, incomes: [] },
    ],
    housing: "rent",
    rentKind: "market",
    rent: 1900,
    careCost: 0,
  };

  describe("benefits rules (city screening guide 1.47.0)", () => {
    test("a working family of four at $3,100 a month", () => {
      const c = chances(family);
      for (const id of [
        "snap",
        "wic",
        "threeK",
        "childHealthPlus",
        "eitc",
        "childTaxCredit",
        "fairFares",
        "medicaid",
        "heap",
        "summerEbt",
        "essentialPlan",
        "freeTaxPrep",
      ] as const)
        expect([id, c[id]]).toEqual([id, "likely"]);
      for (const id of ["preK", "cashAssistance", "scrie", "drie", "careTaxCredit"] as const)
        expect([id, c[id]]).toEqual([id, "unlikely"]);
      // Nobody said whether anyone has a disability, so reduced fare stays open on that one question.
      expect(screen(family).find((r) => r.program.id === "mtaReducedFare")!.needs).toEqual(["disability"]);
    });

    test("SNAP uses the 150% line for earners, with the reason as numbers", () => {
      const snap = screen(family).find((r) => r.program.id === "snap")!;
      expect(snap.why).toEqual([{ k: "under", amount: 3100, limit: 4125, per: "month", size: 4 }]);
    });

    test("the limit itself still counts; a dollar over does not", () => {
      const at = (monthly: number): Household => ({
        people: [{ rel: "self", age: 30, disabled: false, incomes: [{ kind: "wages", monthly }] }],
        careCost: 0,
      });
      expect(chances(at(1995)).snap).toBe("likely");
      expect(chances(at(1996)).snap).toBe("unlikely");
    });

    test("over the earner line but under 200%: maybe, until a disability is known (no one to pay care for)", () => {
      const h: Household = { people: [{ rel: "self", age: 30, incomes: [{ kind: "wages", monthly: 2500 }] }] };
      const snap = screen(h).find((r) => r.program.id === "snap")!;
      expect(snap.chance).toBe("maybe");
      expect(snap.needs).toEqual(["disability"]);
    });

    test("an older renter in a stabilized apartment: rent freeze, SNAP, reduced fare", () => {
      const h: Household = {
        people: [{ rel: "self", age: 70, incomes: [{ kind: "ssRetirement", monthly: 1800 }] }],
        housing: "rent",
        rentKind: "stabilized",
        onLease: true,
      };
      const c = chances(h);
      expect([c.scrie, c.snap, c.mtaReducedFare, c.heap]).toEqual(["likely", "likely", "likely", "likely"]);
      expect(c.drie).toBe("unlikely");
      expect(chances({ ...h, rentKind: "market" }).scrie).toBe("unlikely");
    });

    test("a roommate or relative not on the lease: the apartment can qualify, the applicant cannot", () => {
      const h: Household = {
        people: [{ rel: "self", age: 70, incomes: [{ kind: "ssRetirement", monthly: 1800 }] }],
        housing: "rent",
        rentKind: "stabilized",
      };
      const open = screen(h).find((r) => r.program.id === "scrie")!;
      expect(open.chance).toBe("maybe");
      expect(open.needs).toEqual(["onLease"]);
      // The lease is asked only once the apartment could qualify.
      expect(screen({ ...h, rentKind: undefined }).find((r) => r.program.id === "scrie")!.needs).not.toContain("onLease");
      expect(chances({ ...h, onLease: false }).scrie).toBe("unlikely");
      expect(screen({ ...h, onLease: false }).find((r) => r.program.id === "scrie")!.why).toEqual([{ k: "notOnLease" }]);
    });

    test("not sure of the rent type: still a maybe, pointing at the rent history, and not asked again", () => {
      const h: Household = {
        people: [{ rel: "self", age: 70, incomes: [{ kind: "ssRetirement", monthly: 1800 }] }],
        housing: "rent",
        rentKind: "unsure",
        onLease: true,
      };
      const r = screen(h).find((x) => x.program.id === "scrie")!;
      expect(r.chance).toBe("maybe");
      expect(r.needs).toEqual([]);
      expect(r.why[0]).toEqual({ k: "checkRent" });
      expect(chances({ ...h, people: [{ ...h.people[0]!, incomes: [{ kind: "ssRetirement", monthly: 5000 }] }] }).scrie).toBe("unlikely");
    });

    test("DRIE follows its own guide rule: no hotel units, and gifts count", () => {
      const h: Household = {
        people: [{ rel: "self", age: 50, incomes: [{ kind: "ssDisability", monthly: 3900 }, { kind: "gifts", monthly: 400 }] }],
        housing: "rent",
        rentKind: "stabilized",
        onLease: true,
      };
      // $4,300 a month is $51,600 a year: over DRIE's $50,000 with gifts counted.
      expect(chances(h).drie).toBe("unlikely");
      expect(chances({ ...h, people: [{ ...h.people[0]!, incomes: [{ kind: "ssDisability", monthly: 3900 }] }] }).drie).toBe("likely");
      expect(chances({ ...h, rentKind: "regulatedHotel", people: [{ ...h.people[0]!, incomes: [{ kind: "ssDisability", monthly: 3900 }] }] }).drie).toBe("unlikely");
    });

    test("nothing answered: nothing ruled out, and the first question is who lives here", () => {
      const r = screen({ people: [] });
      expect(r.filter((x) => x.chance === "unlikely")).toEqual([]);
      expect(nextQuestion(r)).toBe("household");
    });

    test("household known, money not: ask about income next; skipping moves on", () => {
      const h: Household = {
        people: [
          { rel: "self", age: 40 },
          { rel: "child", age: 6 },
        ],
      };
      const r = screen(h);
      expect(nextQuestion(r)).toBe("income");
      expect(nextQuestion(r, ["income"])).not.toBe("income");
    });

    test("one total for the household works like per-person incomes", () => {
      const h: Household = {
        people: [
          { rel: "self", age: 34 },
          { rel: "spouse", age: 36 },
          { rel: "child", age: 8 },
          { rel: "child", age: 3 },
        ],
        totalMonthly: 3100,
        totalIsEarned: true,
        careCost: 0,
      };
      expect(monthlyIncome(h)).toBe(3100);
      expect(chances(h).snap).toBe("likely");
      expect(chances(h).eitc).toBe("likely");
    });

    test("a pregnancy counts the unborn child for Medicaid", () => {
      const h: Household = {
        people: [{ rel: "self", age: 28, pregnant: true, incomes: [{ kind: "wages", monthly: 3800 }] }],
      };
      // $45,600 a year is over the 1-person line ($35,591) but under the 2-person line ($48,258).
      expect(chances(h).medicaid).toBe("likely");
      // The city's WIC screen compares against the household as it is, without the unborn child.
      expect(chances(h).wic).toBe("unlikely");
    });

    test("household sizes past 8 grow by the table's last step", () => {
      expect(limitFor(SNAP_150, 8)).toBe(6965);
      expect(limitFor(SNAP_150, 9)).toBe(6965 + 710);
    });

    test("every program names its city rule, code and status", () => {
      for (const p of PROGRAMS) {
        expect(p.code).toMatch(/^S2R\d{3}$/);
        expect(p.src.rule).toMatch(/^S2_R\d{3}$/);
        expect(p.src.rule.replace("_", "")).toBe(p.code);
        expect(p.src.updated).toMatch(/^\d{4}-\d{2}/);
      }
      expect(new Set(PROGRAMS.map((p) => p.id)).size).toBe(PROGRAMS.length);
    });
  });

  describe("one income total, as the checkup asks it", () => {
    test("no income at all still settles the programs that count earnings", () => {
      const c = chances({ people: [{ rel: "self", age: 40 }], totalMonthly: 0, totalIsEarned: false });
      expect(c.cashAssistance).toBe("likely");
      expect(c.eitc).toBe("unlikely");
    });
    test("income mostly not from a job is read as unearned, and the work credit stays open", () => {
      const h: Household = { people: [{ rel: "self", age: 40 }], totalMonthly: 900, totalIsEarned: false };
      expect(monthlyIncome(h, ["wages", "selfEmployment", "boarder"])).toBe(0);
      expect(chances(h).eitc).toBe("maybe");
    });
    test("other adults at home make a Medicaid 'unlikely' a 'maybe', since only the family's income counts", () => {
      const shared = chances({ people: [{ rel: "self", age: 30 }, { rel: "child", age: 5 }, { rel: "other", age: 30 }], totalMonthly: 4000, totalIsEarned: true });
      expect(shared.medicaid).toBe("maybe");
      const alone = chances({ people: [{ rel: "self", age: 30 }, { rel: "child", age: 5 }], totalMonthly: 8000, totalIsEarned: true });
      expect(alone.medicaid).toBe("unlikely");
    });
  });

  test("one adult living alone is never asked about child care", () => {
    for (const monthly of [500, 1500, 2500, 3500, 5000]) {
      const h: Household = { people: [{ rel: "self", age: 30, incomes: [{ kind: "wages", monthly }] }] };
      const asked: Fact[] = [];
      for (let i = 0; i < 12; i++) {
        const f = nextQuestion(screen(h), asked);
        if (!f) break;
        asked.push(f);
      }
      expect(asked).not.toContain("careCost");
    }
  });
});

describe("benefits-answer", () => {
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
        else if (q === "pregnant" || q === "disability" || q === "medicaid") h = answerYesNo(h, q, false);
      }
      expect(nextQuestion(screen(h), answered(h).concat(asked as never[]))).toBeUndefined();
      expect(new Set(asked).size).toBe(asked.length);
    });
  });

  test("apply links point only at the city's benefits site", () => {
    const ids = new Set(PROGRAMS.map((p) => p.id));
    for (const [id, url] of Object.entries(APPLY)) {
      expect(ids.has(id as never)).toBe(true);
      expect(url).toMatch(/^https:\/\/access\.nyc\.gov\/programs\/[a-z0-9-]+\/$/);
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
});

describe("benefits-asked", () => {
  test("asking what help a household can get opens the checkup", () => {
    for (const q of [
      "benefits",
      "what benefits do i qualify for",
      "am I eligible for SNAP?",
      "do i qualify for food stamps",
      "how do i apply for medicaid",
      "can we get WIC",
      "how to sign up for fair fares",
      "help paying my heating bill",
      "nyc benefits",
      "government assistance programs I'm eligible for",
    ])
      expect([q, benefitsAsked(q)]).toEqual([q, true]);
  });

  test("asking where the help is stays with the map, and other uses of the words stay out", () => {
    for (const q of [
      "snap office near me",
      "where can i apply for food stamps",
      "benefits center in the bronx",
      "medicaid office in brooklyn",
      "benefits of living in astoria",
      "who qualifies for rent stabilization",
      "is 350 5th ave rent stabilized",
      "food pantry near me",
    ])
      expect([q, benefitsAsked(q)]).toEqual([q, false]);
    expect(helpKindsOf("where can i apply for food stamps")).toEqual(["benefits"]);
  });
});
