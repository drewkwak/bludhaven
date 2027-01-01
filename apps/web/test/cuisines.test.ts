import { describe, expect, test } from "bun:test";
import { parseQuery, serializeQuery } from "@bludhaven/schema";
import { cuisineQuery } from "../src/lib/askLocal";
import { describeQuery, readsBoth } from "../src/lib/askFits";
import { stackAsked } from "../src/lib/chainRead";
import { viewOfQuery } from "../src/lib/queryView";
import {
  CUISINES,
  cuisineAsk,
  cuisineName,
  cuisinesAsked,
  rankCuisines,
  readCuisineCat,
  type CuisinesFile,
} from "../src/lib/cuisines";

const cat = (q: string) => {
  const m = cuisineQuery(q)?.measures[0];
  return m && "dataset" in m ? m.cat : undefined;
};

const FILE: CuisinesFile = {
  v: 1,
  as_of: "2026-12-01",
  since: "2025-06-01",
  cuisines: ["American", "Pizza", "Japanese", "Chinese/Japanese"],
  city: [100, 60, 40, 5],
  borough: {},
  nta: { MN0501: [30, 5, 12], BK0102: [20, 10, 3], BX0101: [10, 2] },
  zip: { "10001": [20, 3, 9, 4], "10002": [10, 4, 4], "11211": [20, 10, 2] },
  zip_boro: { "10001": "36061", "10002": "36061", "11211": "36047" },
};

describe("restaurants by cuisine, as asked", () => {
  test("reads the cuisines, the areas and the order", () => {
    expect(cat("which zipcode has more japanese restaurants than pizza?")).toBe("zip-vs-japanese-pizza");
    expect(cat("which neighborhood has the most pizza places")).toBe("nta-most-pizza");
    expect(cat("zip codes with the fewest chinese restaurants")).toBe("zip-fewest-chinese");
    expect(cat("which borough has the most sushi")).toBe("borough-most-japanese");
    expect(cat("¿qué código postal tiene más restaurantes japoneses que pizzerías?")).toBe("zip-vs-japanese-pizza");
    expect(cat("¿qué barrios tienen más taquerías?")).toBe("nta-most-mexican");
  });
  test("a cuisine word needs food beside it unless it is food", () => {
    expect(cuisineAsk("neighborhoods with the most chinese residents")).toBeUndefined();
    expect(cuisineAsk("neighborhoods with the most asian people")).toBeUndefined();
    expect(cuisinesAsked("more latin american restaurants than pizza").map((c) => c.key)).toEqual(["latin", "pizza"]);
  });
  test("not a ranking of areas: someone else's answer", () => {
    expect(cuisineAsk("japanese restaurants in astoria")).toBeUndefined();
    expect(cuisineAsk("best pizza near me")).toBeUndefined();
  });
  test("a borough named scopes the ranking", () => {
    const q = cuisineQuery("brooklyn neighborhoods with the most pizza places");
    expect(q?.entities).toEqual([{ kind: "borough", id: "36047" }]);
  });
  test("the query survives the URL and Ask reads what it ranks", () => {
    const q = cuisineQuery("which zipcode has more japanese restaurants than pizza?");
    if (!q) throw new Error("no query");
    const m = parseQuery(serializeQuery(q))?.measures[0];
    expect(m && "dataset" in m ? m.cat : undefined).toBe("zip-vs-japanese-pizza");
    expect(describeQuery(q)).toMatch(/ZIP codes where Japanese restaurants outnumber pizza restaurants/);
    expect(viewOfQuery(q, {}).layers).toEqual(["boro"]);
    // Two things and an area read as a stack; this answer reads both itself, so Ask is still offered it.
    expect(stackAsked("which zipcode has more japanese restaurants than pizza?")).toBe(true);
    expect(readsBoth(q)).toBe(true);
  });
  test("ranks: most, fewest among places with enough restaurants, and where one outnumbers another", () => {
    const vs = rankCuisines(FILE, { grain: "zip", order: "vs", a: "japanese", b: "pizza" });
    // 10001: 9 Japanese (Chinese/Japanese is its own label) to 3 pizza; 10002: 4 to 4 is no lead.
    expect(vs.rows.map((r) => [r.id, r.a, r.b])).toEqual([["10001", 9, 3]]);
    expect(vs.places).toBe(3);
    expect(rankCuisines(FILE, { grain: "nta", order: "most", a: "pizza" }).rows.map((r) => r.id)).toEqual([
      "BK0102",
      "MN0501",
      "BX0101",
    ]);
    expect(rankCuisines(FILE, { grain: "nta", order: "fewest", a: "japanese" }).rows.map((r) => r.id)).toEqual([
      "BK0102",
      "MN0501",
    ]);
    expect(rankCuisines(FILE, { grain: "zip", order: "most", a: "pizza" }, "36061").rows.map((r) => r.id)).toEqual([
      "10002",
      "10001",
    ]);
  });
  test("every cuisine has a name in each language", () => {
    for (const c of CUISINES) expect(cuisineName(c, "zh-hans"), c.key).not.toBe(c.en);
    const [japanese, soul] = [CUISINES.find((c) => c.key === "japanese"), CUISINES.find((c) => c.key === "soul")];
    if (!japanese || !soul) throw new Error("missing cuisine");
    expect(cuisineName(japanese, "es")).toBe("japonesa");
    expect(cuisineName(japanese, "zh-hans")).toBe("日本");
    expect(cuisineName(japanese, "zh-hant")).toBe("日本");
    expect(cuisineName(soul, "en")).toBe("soul food");
  });
  test("a bad category is nothing", () => {
    expect(readCuisineCat("zip-vs-japanese")).toBeUndefined();
    expect(readCuisineCat("zip-most-nachos")).toBeUndefined();
  });
});
