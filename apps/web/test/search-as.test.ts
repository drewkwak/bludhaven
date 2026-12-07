// The box's "searching for" menu: a search picked as one kind of thing looks for that kind only, and
// says so when none is found, never something of another kind. Run against the golden list's files.
import { beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { freshSearch, loadEnv, stubFetch, type Env } from "../evals/search/harness";
import { ADDRESSES } from "../evals/search/addresses";
import { routeSearch, type SearchAs } from "../src/features/search/route";

let env: Env;
beforeAll(async () => {
  const dir = join(import.meta.dir, "../evals/search/pub");
  stubFetch(dir, ADDRESSES);
  env = await loadEnv(dir);
});

const run = (text: string, as: SearchAs) =>
  routeSearch(text, { boot: env.boot, places: env.places, search: freshSearch(), hits: [], active: 0, as });

describe("searching for one kind", () => {
  test("a question goes to Ask as typed, whatever its words", async () => {
    expect(await run("bushwick", "question")).toMatchObject({ do: "ask", text: "bushwick" });
  });
  test("a neighborhood opens the place, and an address there is not one", async () => {
    expect(await run("bushwick", "place")).toMatchObject({ do: "place", rule: "as-place" });
    expect(await run("bedford-stuy", "place")).toMatchObject({ do: "place" });
    expect(await run("350 5th Ave", "place")).toMatchObject({ do: "say", rule: "as-place-none" });
  });
  test("an address opens the address, and a neighborhood is not one", async () => {
    expect((await run("350 5th Ave", "address")).rule).toMatch(/^address/);
    expect(await run("bushwick", "address")).toMatchObject({ do: "say", rule: "as-address-none" });
  });
  test("a business opens its page, and a place name is not one", async () => {
    expect(await run("Joe's Pizza Carmine St", "business")).toMatchObject({ do: "biz", id: "40575863" });
    expect((await run("zzqx", "business")).do).toBe("say");
  });
  test("a landlord with no names published says none was found", async () => {
    expect(await run("pinnacle", "landlord")).toMatchObject({ do: "say", rule: "as-landlord-none" });
  });
  test("auto is the search as it always was", async () => {
    expect((await run("bushwick", "auto")).do).not.toBe("say");
  });
});
