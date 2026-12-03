// Where Ask's analysis recipes run, the search box sends the questions they answer to Ask, not to a
// built-in map (ADR 0039); where they don't, the box reads those questions as it always did.
import { describe, expect, test } from "bun:test";
import { RECIPE_CASES } from "../evals/ask/recipes";
import { ADDRESSES } from "../evals/search/addresses";
import { freshSearch, loadEnv, stubFetch, type Addresses } from "../evals/search/harness";
import { routeSearch } from "../src/features/search/route";
import { findingAsked } from "../src/lib/questions";

const PUB = new URL("../evals/search/pub", import.meta.url).pathname;
stubFetch(PUB, ADDRESSES as Addresses);
const env = await loadEnv(PUB);
const route = (q: string, recipes: boolean) =>
  routeSearch(q, { boot: env.boot, places: env.places, search: freshSearch(), hits: [], active: 0, recipes });

describe("the search box with the recipes on", () => {
  test("sends every English golden recipe question to Ask", async () => {
    for (const c of RECIPE_CASES.filter((x) => x.lang === "en"))
      expect({ q: c.q, to: (await route(c.q, true)).do }).toEqual({ q: c.q, to: "ask" });
  });
  test("reads a building finding as one, and a plain building question as before", () => {
    expect(findingAsked("What is the average age of buildings that get the most no-heat complaints?")).toBe(true);
    expect(findingAsked("are the buildings with the most evictions older or newer")).toBe(true);
    expect(findingAsked("how old is this building")).toBe(false);
    expect(findingAsked("rats in Bushwick")).toBe(false);
  });
  test("leaves the box as it was when the recipes are off", async () => {
    const q = "are no heat complaints rising citywide";
    expect((await route(q, true)).rule).toBe("finding");
    expect((await route(q, false)).rule).not.toBe("finding");
  });
});
