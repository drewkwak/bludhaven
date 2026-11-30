import { describe, expect, test } from "bun:test";
import { claimsLocal, contextNeed, lotPlan, missingNeed, withPlace } from "../src/lib/askLocal";
import { USEFUL } from "../evals/ask/useful";

const q = (n: number) => USEFUL.find((u) => u.n === n)!.q;
const none = { search: { sel: [] as string[], focus: undefined } };

describe("what Ask needs before it can answer", () => {
  test("a question about this building, with no building on screen, asks for one", () => {
    for (const u of USEFUL.filter((x) => x.ctx === "building")) expect(contextNeed(u.q, none), u.q).toBe("building");
    expect(contextNeed(q(5), { ...none, building: "1009720001" })).toBeUndefined();
    // An address in the question is the building.
    expect(contextNeed("evictions at 350 5th Ave", none)).toBeUndefined();
    // A number and a name ("1 City Point") is looked up in the address points; a name alone isn't an
    // address, so Ask asks for one (QA-84). A place by name is not a building.
    expect(contextNeed("is 1 City Point a good building to rent in?", none)).toBeUndefined();
    expect(lotPlan("is 1 City Point a good building to rent in?", undefined)).toEqual({ addresses: ["1 City Point"] });
    expect(contextNeed("is the Dakota a good building to rent in?", none)).toBe("building");
    expect(contextNeed("is 444 Lexington Ave a good building to rent in?", none)).toBeUndefined();
    expect(contextNeed("is bushwick a good place to rent", none)).toBeUndefined();
  });

  test("a question about my neighborhood, with no place on screen, asks for one", () => {
    for (const n of [15, 25, 30, 46]) expect(contextNeed(q(n), none), q(n)).toBe("place");
    expect(contextNeed(q(25), { search: { sel: [], focus: "nta:BK0401" } })).toBeUndefined();
    // Questions that name their place, or ask citywide, need nothing.
    for (const n of [16, 17, 19, 21, 32, 41, 47]) expect(contextNeed(q(n), none), q(n)).toBeUndefined();
  });

  test("a question whose data isn't published says which set", () => {
    const staging: Record<string, unknown> = {
      rent: 1,
      acs: 1,
      nypd: 1,
      trees: 1,
      area: 1,
      intersections: 1,
      bikelanes: 1,
      collisions: 1,
      environment: 1,
      precincts: 1,
      dobbisjobs: 1,
      sales: 1,
      "housing-database-project-level": 1,
    };
    expect(missingNeed(q(36), staging)).toBe("missing-landlords");
    expect(missingNeed(q(37), staging)).toBe("missing-landlords");
    expect(missingNeed(q(38), staging)).toBe("missing-buildings");
    expect(missingNeed(q(39), staging)).toBe("missing-rentstab");
    expect(missingNeed(q(50), staging)).toBe("missing-standouts");
    expect(missingNeed(q(3), staging)).toBe("missing-buildings");
    // An address with no building data lands on the address (CommandLine), not on "not published".
    expect(missingNeed(q(1), staging)).toBeUndefined();
    for (const n of [20, 21, 22, 23, 24, 26, 27, 35, 42, 49]) expect(missingNeed(q(n), staging), q(n)).toBeUndefined();
  });

  test("the bar hands Ask every question a local route or a needed place answers", () => {
    const claimed = USEFUL.filter((u) => claimsLocal(u.q)).map((u) => u.n);
    for (const n of [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 25, 30, 35, 36, 37, 38, 39, 46, 49, 50])
      expect(claimed, q(n)).toContain(n);
    // A plain map question stays a map.
    expect(claimsLocal("rent in Astoria")).toBe(false);
    expect(claimsLocal("film permits in brooklyn")).toBe(false);
  });

  test("a picked place takes the place of 'my neighborhood' or 'near me'", () => {
    expect(withPlace("Is crime going up in my neighborhood?", "Bushwick")).toBe("Is crime going up in Bushwick?");
    expect(withPlace("Restaurants that failed inspection near me", "Astoria")).toBe(
      "Restaurants that failed inspection near Astoria",
    );
    expect(withPlace("Tell me everything about this tract", "Bushwick")).toBe("Tell me everything about Bushwick");
    expect(withPlace("How noisy is it?", "Bushwick")).toBe("How noisy is it in Bushwick");
  });
});

test("a new address takes the place of the one that wasn't found", async () => {
  const { withAddress } = await import("../src/lib/askLocal");
  expect(withAddress("Is 123 Main St a good building to rent in?", "123 Main St, Queens")).toBe("Is 123 Main St, Queens a good building to rent in?");
  expect(withAddress("Has this building had heat complaints?", "350 5th Ave")).toBe("Has this building had heat complaints at 350 5th Ave");
});

test("an owner asked about a place by name asks for the building's address (QA-210)", () => {
  const none = { search: { sel: [], focus: undefined, query: undefined } };
  expect(contextNeed("who is the landlord of Stuyvesant Town", none)).toBe("building");
  expect(contextNeed("who owns 1 Stuyvesant Oval", none)).toBeUndefined();
  expect(contextNeed("who is the landlord of Stuyvesant Town", { ...none, building: "1009720001" })).toBeUndefined();
});
