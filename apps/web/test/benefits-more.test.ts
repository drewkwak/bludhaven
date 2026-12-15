// The wider benefits catalog (lib/benefits/more.ts and the cross-reading rules in rules.ts).
import { describe, expect, test } from "bun:test";
import en from "../messages/en.json";
import es from "../messages/es.json";
import zh from "../messages/zh-hans.json";
import type { Household } from "../src/lib/benefits/facts";
import { nextQuestion, screen } from "../src/lib/benefits/engine";
import { PROGRAMS, type ProgramId } from "../src/lib/benefits/rules";
import { programLink } from "../src/lib/benefits/links";

const result = (h: Household, id: ProgramId) => {
  const r = screen(h).find((x) => x.program.id === id);
  if (!r) throw new Error(`no program ${id}`);
  return r;
};
const chance = (h: Household, id: ProgramId) => result(h, id).chance;

describe("the catalog", () => {
  test("covers far more than the guide's core 21, each with words in every language", () => {
    expect(PROGRAMS.length).toBeGreaterThanOrEqual(75);
    for (const { id } of PROGRAMS)
      for (const msgs of [en, es, zh] as Record<string, unknown>[]) {
        expect([id, typeof msgs[`benefits_p_${id}`]]).toEqual([id, "string"]);
        expect([id, typeof msgs[`benefits_d_${id}`]]).toEqual([id, "string"]);
      }
  });

  test("a program that can end on its own criteria has a criteria line to show", () => {
    const people: Household[] = [
      { people: [] },
      {
        people: [{ rel: "self", age: 70, disabled: true, veteran: true, unemployed: true, pregnant: true }],
        housing: "own",
        urgent: ["eviction"],
        totalMonthly: 1000,
      },
      {
        people: [{ rel: "self", age: 30, disabled: false, veteran: false, unemployed: false, pregnant: false }],
        housing: "rent",
        urgent: [],
        totalMonthly: 9000,
      },
    ];
    for (const h of people)
      for (const r of screen(h))
        if (r.why.some((w) => w.k === "criteria") || r.chance === "other")
          for (const msgs of [en, es, zh] as Record<string, unknown>[])
            expect([r.program.id, typeof msgs[`benefits_w_${r.program.id}`]]).toEqual([r.program.id, "string"]);
  });

  test("most programs have somewhere to go next", () => {
    const linked = PROGRAMS.filter((p) => programLink(p.id, "en")).length;
    expect(linked / PROGRAMS.length).toBeGreaterThan(0.9);
  });
});

describe("owners", () => {
  const owner: Household = {
    people: [
      { rel: "self", age: 70 },
      { rel: "spouse", age: 68 },
    ],
    housing: "own",
    totalMonthly: 3000,
  };

  test("an older owning couple at $36,000 a year: STAR, SCHE and EPIC", () => {
    expect(chance(owner, "star")).toBe("likely");
    expect(chance(owner, "sche")).toBe("likely");
    expect(chance(owner, "epic")).toBe("likely");
    expect(chance(owner, "medicareSavings")).toBe("likely");
    expect(chance(owner, "cnycn")).toBe("likely");
    expect(chance(owner, "homeFirst")).toBe("unlikely");
  });

  test("SCHE stops at $58,399; renters get none of the owner programs", () => {
    expect(chance({ ...owner, totalMonthly: 5000 }, "sche")).toBe("unlikely");
    for (const id of ["star", "sche", "dhe", "vetExemption"] as const)
      expect(chance({ ...owner, housing: "rent" }, id)).toBe("unlikely");
  });

  test("the veterans' exemption asks about service only once ownership is known", () => {
    expect(result({ people: [{ rel: "self", age: 50 }] }, "vetExemption").needs).toEqual(["housing"]);
    expect(result({ ...owner }, "vetExemption").needs).toEqual(["veteran"]);
    expect(chance({ ...owner, people: [{ rel: "self", age: 70, veteran: true }] }, "vetExemption")).toBe("likely");
  });
});

describe("urgent needs", () => {
  const renter: Household = {
    people: [
      { rel: "self", age: 35 },
      { rel: "child", age: 4 },
    ],
    housing: "rent",
    totalMonthly: 2500,
  };

  test("facing eviction: a free lawyer, Homebase, One Shot Deal and FHEPS all come forward", () => {
    const h = { ...renter, urgent: ["eviction" as const] };
    expect(chance(h, "rightToCounsel")).toBe("likely");
    expect(chance(h, "homebase")).toBe("likely");
    expect(chance(h, "oneShotDeal")).toBe("maybe");
    expect(chance(h, "fheps")).toBe("maybe");
  });

  test("nothing urgent rules the crisis programs out; not asked yet keeps them open", () => {
    const calm = { ...renter, urgent: [] };
    for (const id of ["rightToCounsel", "homebase", "oneShotDeal", "shelter"] as const)
      expect(chance(calm, id)).toBe("unlikely");
    expect(result(renter, "rightToCounsel").needs).toEqual(["urgent"]);
  });

  test("above twice the poverty line, eviction still gets a lawyer's advice", () => {
    const r = result({ ...renter, urgent: ["eviction"], totalMonthly: 9000 }, "rightToCounsel");
    expect(r.chance).toBe("maybe");
    expect(r.why[0]).toEqual({ k: "criteria" });
  });

  test("no steady place to stay: shelter intake and Head Start's housing rule", () => {
    const h = { ...renter, housing: "withOthers" as const, urgent: ["homeless" as const], totalMonthly: 6000 };
    expect(chance(h, "shelter")).toBe("likely");
    expect(chance(h, "headStart")).toBe("likely");
  });
});

describe("the rest of the guide", () => {
  test("NYCHA residents: Big Apple Connect and REES", () => {
    const h: Household = { people: [{ rel: "self", age: 40 }], housing: "nycha", rentKind: "nycha" };
    expect(chance(h, "bigAppleConnect")).toBe("likely");
    expect(chance(h, "rees")).toBe("likely");
    expect(chance({ ...h, housing: "rent", rentKind: "market" }, "bigAppleConnect")).toBe("unlikely");
  });

  test("young people: SYEP 14 to 24, COMPASS 5 to 17, summer meals to 18", () => {
    const h: Household = {
      people: [
        { rel: "self", age: 45 },
        { rel: "child", age: 15 },
      ],
    };
    expect(chance(h, "syep")).toBe("likely");
    expect(chance(h, "compass")).toBe("likely");
    expect(chance(h, "summerMeals")).toBe("likely");
    expect(chance({ people: [{ rel: "self", age: 45 }] }, "syep")).toBe("unlikely");
  });

  test("Section 8 under the line is still a maybe: the list is closed to most", () => {
    const r = result({ people: [{ rel: "self", age: 40 }], totalMonthly: 2000 }, "section8");
    expect(r.chance).toBe("maybe");
    expect(r.needs).toEqual([]);
  });

  test("Marketplace plans only once Medicaid and the Essential Plan are out of reach", () => {
    const low: Household = { people: [{ rel: "self", age: 40, medicaid: false }], totalMonthly: 1500 };
    expect(chance(low, "qhp")).toBe("unlikely");
    expect(chance({ ...low, totalMonthly: 9000 }, "qhp")).toBe("likely");
  });

  test("Fair Fares at 200% of the poverty line: $2,600 a month for one now counts", () => {
    expect(chance({ people: [{ rel: "self", age: 30 }], totalMonthly: 2600 }, "fairFares")).toBe("likely");
    expect(chance({ people: [{ rel: "self", age: 30 }], totalMonthly: 2700 }, "fairFares")).toBe("unlikely");
  });

  test("services open to everyone sit apart from the screened list", () => {
    const h: Household = { people: [{ rel: "self", age: 30 }], totalMonthly: 3000 };
    for (const id of ["nyc988", "foodPantries", "familyJustice", "immigrationLegal", "nycCare"] as const)
      expect(chance(h, id)).toBe("other");
  });

  test("the new questions get asked, and only when they settle something", () => {
    const h: Household = {
      people: [{ rel: "self", age: 40, disabled: false, pregnant: false, medicaid: false, unemployed: false }],
      totalMonthly: 2000,
      totalIsEarned: true,
      housing: "rent",
      rentKind: "market",
      careCost: 0,
    };
    expect(nextQuestion(screen(h))).toBe("urgent");
    expect(nextQuestion(screen({ ...h, urgent: [] }))).toBe("veteran");
  });
});
