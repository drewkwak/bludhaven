// What a stack's note says about the words it left out. Run against the golden list's files.
import { beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { freshSearch, loadEnv, stubFetch, type Env } from "../evals/search/harness";
import { ADDRESSES } from "../evals/search/addresses";
import { routeSearch } from "../src/features/search/route";

let env: Env;
beforeAll(async () => {
  const dir = join(import.meta.dir, "../evals/search/pub");
  stubFetch(dir, ADDRESSES);
  env = await loadEnv(dir);
});

const noteOf = async (text: string) => {
  const d = await routeSearch(text, { boot: env.boot, places: env.places, search: freshSearch(), hits: [], active: 0 });
  return "note" in d ? (d.note ?? "") : "";
};

describe("stack notes", () => {
  test("two boroughs are the reason for the whole city, never words left out (QA-495)", async () => {
    const note = await noteOf("brooklyn and queens neighborhoods with rats and evictions");
    expect(note).toContain("Brooklyn + Queens");
    expect(note).not.toContain("Left out");
  });
  test("other words left out are still listed", async () => {
    expect(await noteOf("neighborhoods with rats and evictions that rose last year")).toContain(
      "Left out: “rose last year”",
    );
  });
  test("a change over time is left out as a phrase, never one word of it", async () => {
    expect(await noteOf("neighborhoods where crime went up and rent is cheap")).toContain("Left out: “went up”");
    expect(await noteOf("neighborhoods where crime is going up and rent is cheap")).toContain("Left out: “is going up”");
  });
});
