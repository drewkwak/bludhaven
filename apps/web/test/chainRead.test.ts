import { describe, expect, test } from "bun:test";
import { addStep, serializeChain } from "@bludhaven/schema";
import { editChain, readChain } from "../src/lib/chainRead";

/** Level, scope and steps as the URL writes them, or "none" when the words are not a chain. */
function read(text: string, single = false): string {
  const got = readChain(text, single);
  if (!got) return "none";
  const u = serializeChain(got.chain);
  return [got.addOnly ? "add" : (u.grain ?? "auto"), u.scope ?? "city", u.chain].join(" ");
}

describe("readChain", () => {
  test("a count before a measure cuts it, as a count of things", () => {
    expect(read("ZIP codes with 40+ bars, then rats")).toBe(
      "zip city liquor.food-and-beverage-business:raw:ge:40~rodents:d:any",
    );
    expect(read("zip codes with at least 40 bars and rats")).toBe(
      "zip city liquor.food-and-beverage-business:raw:ge:40~rodents",
    );
    expect(read("zip codes with more than 40 bars and rats")).toBe(
      "zip city liquor.food-and-beverage-business:raw:ge:41~rodents",
    );
    expect(read("zip codes with fewer than 5 liquor stores and crime")).toBe(
      "zip city liquor.liquor-store:raw:le:4~nypd",
    );
  });

  test("a rule after a measure stays with it across 'and'", () => {
    expect(read("neighborhoods with rats above average and evictions")).toBe("nta city rodents:d:above~evictions");
    expect(read("neighborhoods with above-average rats and evictions")).toBe(
      "nta city rodents:d:above~evictions:d:above",
    );
    expect(read("zip codes with 40+ bars then rats above average")).toBe(
      "zip city liquor.food-and-beverage-business:raw:ge:40~rodents:d:above",
    );
  });

  test("'per' goes with the measure before it", () => {
    expect(read("neighborhoods with noise per person and trees")).toBe("nta city noise311:res~trees");
    expect(read("neighborhoods with rats and HPD violations per home")).toBe("nta city rodents~hpd:homes");
  });

  test("a borough scopes the chain; a count before the level is a top n", () => {
    expect(read("brooklyn neighborhoods with shootings and arrests")).toBe("nta borough:36047 shootings~arrests");
    expect(read("the 10 zip codes with the most shootings and arrests")).toBe("zip city shootings:d:top:10~arrests");
  });

  test("searches that are not chains go on to the other readers", () => {
    expect(read("noise complaints")).toBe("none");
    expect(read("rats in bushwick")).toBe("none");
    expect(read("zip codes with bars")).toBe("none");
    expect(read("the 10 neighborhoods with the most shootings")).toBe("none");
    expect(read("neighborhoods with rats and good schools")).toBe("none");
    expect(read("rent in astoria")).toBe("none");
  });

  test("income words carry their own side of the city", () => {
    expect(read("low income neighborhoods with high evictions")).toBe(
      "nta city acs.median_household_income:d:below~evictions:d:above",
    );
    expect(read("wealthy zip codes with the most bars")).toBe(
      "zip city acs.median_household_income:d:above~liquor.food-and-beverage-business:d:above",
    );
  });

  test("rent words, and a word's own side is no ranking's cut", () => {
    expect(read("neighborhoods with high rent and evictions")).toBe("nta city rent:d:above~evictions");
    expect(read("most expensive neighborhoods in brooklyn")).toBe("none");
    expect(read("cheapest neighborhoods")).toBe("none");
  });

  test("two measures with no level, or 'areas', leave the level to the data", () => {
    expect(read("bars and rats")).toBe("auto city liquor.food-and-beverage-business~rodents");
    expect(read("areas with the most heat complaints and evictions")).toBe(
      "auto city 311x.heat-hot-water:d:above~evictions:d:above",
    );
    expect(read("zip codes with the most bars", true)).toBe("zip city liquor.food-and-beverage-business");
  });

  test("steps alone add to a chain already open", () => {
    expect(read("add noise")).toBe("add city noise311");
    expect(read("and rats above average")).toBe("add city rodents:d:above");
    const open = readChain("ZIP codes with 40+ bars, then rats");
    const more = readChain("add evictions");
    if (!open || !more) throw new Error("not read");
    const merged = more.chain.steps.reduce(addStep, open.chain);
    expect(serializeChain(merged).chain).toBe("liquor.food-and-beverage-business:raw:ge:40~rodents:d:any~evictions");
  });
});

describe("readChain qualifiers and edits", () => {
  test("high, low and few weigh against the city", () => {
    expect(read("neighborhoods with rats high but bars are few")).toBe(
      "nta city rodents:d:above~liquor.food-and-beverage-business:d:below",
    );
    expect(read("cheap zip codes with low crime")).toBe("zip city rent:d:below~nypd:d:below");
  });

  test("edits to an open chain", () => {
    const open = readChain("neighborhoods with rats and evictions and noise");
    if (!open) throw new Error("not read");
    const ed = (t: string) => {
      const e = editChain(t, open.chain);
      if (e === null) return "none";
      if (e === undefined) return "empty";
      const u = serializeChain(e);
      return [u.grain ?? "auto", u.scope ?? "city", u.chain, u.sort ?? 0].join(" ");
    };
    expect(ed("only in queens")).toBe("nta borough:36081 rodents~evictions~noise311 0");
    expect(ed("by zip code instead")).toBe("zip city rodents~evictions~noise311 0");
    expect(ed("remove rats")).toBe("nta city evictions~noise311 0");
    expect(ed("sort by evictions")).toBe("nta city rodents~evictions~noise311 1");
    expect(ed("remove rats, evictions and noise")).toBe("empty");
    expect(ed("rats above average")).toBe("none");
  });
});

describe("readChain wordings people type", () => {
  test("slips, 'many', a side said after its measure, and plural sides", () => {
    expect(read("low inocme neighborhoods with lots of bars")).toBe(
      "nta city acs.median_household_income:d:below~liquor.food-and-beverage-business:d:above",
    );
    expect(read("ric hneighborhoods with hardly any bars")).toBe(
      "nta city acs.median_household_income:d:above~liquor.food-and-beverage-business:d:below",
    );
    expect(read("zip codes with many rats and few trees")).toBe("zip city rodents:d:above~trees:d:below");
    expect(read("neighborhoods where rent is above the city rate and crime is below")).toBe(
      "nta city rent:d:above~nypd:d:below",
    );
    expect(read("census tracts with rats and noise high")).toBe("tract city rodents:d:above~noise311:d:above");
    expect(read("where are rats worst and incomes lowest in brooklyn")).toBe(
      "auto borough:36047 rodents:d:above~acs.median_household_income:d:below",
    );
  });

  test("one held measure beside one not held opens a partial stack that names what it left out", () => {
    const got = readChain("show me neighborhoods that are poor and have bad air", false, "partial");
    expect(got?.chain.steps.map((st) => `${st.measure.dataset}:${st.keep}`)).toEqual(["acs:below"]);
    expect(got?.left).toEqual(["bad air"]);
    expect(read("compare rats and restaurants with bad grades by zip")).toBe("zip city rodents~grades.c");
  });

  test("both, the most and fewer cut in a stack (QA-425)", () => {
    expect(read("where do felony assaults and noise complaints both run high")).toBe(
      "auto city crimetypes.felony-assault:d:above~noise311:d:above",
    );
    expect(read("neighborhoods where rats and evictions are both low")).toBe(
      "nta city rodents:d:below~evictions:d:below",
    );
    expect(read("brooklyn zip codes with the most crashes, then add street trees")).toBe(
      "zip borough:36047 collisions:d:above~trees:d:any",
    );
    expect(read("most shootings and least trees")).toBe("auto city shootings:d:above~trees:d:below");
    expect(read("the 10 zip codes with the most shootings")).toBe("none");
  });

  test("crime types, 'zip' and 'overlap'", () => {
    expect(read("top 20 neighborhoods for shootings, then add felony assaults")).toBe(
      "nta city shootings:d:top:20~crimetypes.felony-assault:d:any",
    );
    expect(read("rats vs income by zip")).toBe("zip city rodents~acs.median_household_income");
    expect(read("where do evictions and hpd violations overlap")).toBe("auto city evictions~hpd");
    expect(read("neighborhoods with robberies and burglaries")).toBe("nta city crimetypes.robbery~crimetypes.burglary");
  });

  test("a measure named with its own word is one step; a median is never 'any'", () => {
    expect(read("places where rents are cheap but crime is high")).toBe("auto city rent:d:below~nypd:d:above");
    expect(read("compare rodent complaints with income across neighborhoods")).toBe(
      "nta city rodents~acs.median_household_income",
    );
  });

  test("a loose reading passes over a few words that change nothing, never a risky one", () => {
    const loose = (t: string) => {
      const got = readChain(t, false, "loose");
      return got ? serializeChain(got.chain).chain : "none";
    };
    expect(read("neighborhoods that suffer from both rats and evictions")).toBe("none");
    expect(loose("neighborhoods that suffer from both rats and evictions")).toBe("rodents~evictions");
    expect(loose("neighborhoods where evictions rose and rats are high")).toBe("none");
    expect(loose("neighborhoods with rats and evictions but not crime")).toBe("none");
    expect(loose("neighborhoods with high asthma and evictions")).toBe("none");
    expect(loose("zip codes struggling with bars")).toBe("none");
  });

  test("'not many', 'is highest' and a side shared by two measures (QA-415)", () => {
    expect(read("high rents but not many evictions")).toBe("auto city rent:d:above~evictions:d:below");
    expect(read("neighborhoods where evictions are highest and incomes lowest")).toBe(
      "nta city evictions:d:above~acs.median_household_income:d:below",
    );
    expect(read("neighborhoods with lots of robberies and burglaries")).toBe(
      "nta city crimetypes.robbery:d:above~crimetypes.burglary:d:above",
    );
  });

  test("a partial reading keeps the measures and lists what it left out (QA-412, QA-414)", () => {
    const part = readChain("where evictions rose and rats are high", false, "partial");
    expect(part?.left).toEqual(["rose"]);
    expect(part ? serializeChain(part.chain).chain : "none").toBe("evictions~rodents:d:above");
    expect(read("compare evictions and rent burden")).toBe("none");
    expect(readChain("compare evictions and rent burden", false, "loose")).toBeUndefined();
  });
});

describe("sides said after a measure", () => {
  test("'is bad', 'add' and 'the worst' keep their sides (QA-435)", () => {
    expect(read("zip codes in queens where rats are bad, add evictions")).toBe(
      "zip borough:36081 rodents:d:above~evictions:d:any",
    );
    expect(read("the worst neighborhoods for heat complaints that also have lots of evictions")).toBe(
      "nta city 311x.heat-hot-water:d:above~evictions:d:above",
    );
    expect(read("rats where noise is high")).toBe("auto city rodents~noise311:d:above");
  });
});

describe("round 75 readings", () => {
  test("safety words are crime on its side (QA-439)", () => {
    expect(read("least safe neighborhoods with the cheapest rent")).toBe("nta city nypd:d:above~rent:d:below");
    expect(read("safest neighborhoods with high incomes")).toBe(
      "nta city nypd:d:below~acs.median_household_income:d:above",
    );
  });

  test("a removal inside the search drops that step; sort by orders by it (QA-440, QA-444)", () => {
    const cut = readChain("zip codes with rats and evictions, then remove the rats", true);
    expect(cut ? serializeChain(cut.chain).chain : "none").toBe("evictions");
    const sorted = readChain("neighborhoods with rats and evictions, sort by evictions");
    expect(sorted?.chain.sort).toBe(1);
    expect(sorted?.chain.steps.length).toBe(2);
  });

  test("lowest, worse, a swapped short word and 'where' keep their sides (QA-442)", () => {
    expect(read("neighborhoods with the highest rents but the lowest incomes")).toBe(
      "nta city rent:d:above~acs.median_household_income:d:below",
    );
    expect(read("zip codes with hihg evictions and rats")).toBe("zip city evictions:d:above~rodents:d:above");
    expect(read("where is it cold inside, and where are the rats?")).toBe(
      "auto city 311x.heat-hot-water:d:above~rodents:d:any",
    );
    expect(read("rats + evictions bk")).toBe("auto borough:36047 rodents~evictions");
  });
});

describe("edits on an open stack", () => {
  const open = {
    grain: "nta" as const,
    scope: { kind: "borough" as const, id: "36061" },
    steps: [
      { measure: { dataset: "rodents" }, norm: "d" as const, keep: "above" as const },
      { measure: { dataset: "evictions" }, norm: "d" as const, keep: "above" as const },
    ],
    sort: 0,
  };
  test("remove a borough runs citywide; a new search with a removal is not an edit", () => {
    expect(editChain("then remove manhattan", open)?.scope).toEqual({ kind: "city" });
    expect(editChain("lots of shootings, then remove rats and add felony assaults", open)).toBeNull();
  });
});

describe("round 76 readings", () => {
  test("cold inside keeps its own side beside a trailing 'are low' (QA-448)", () => {
    expect(read("neighborhoods where it's cold inside and incomes are low")).toBe(
      "nta city 311x.heat-hot-water:d:above~acs.median_household_income:d:below",
    );
  });

  test("a borough left out or a pair of boroughs runs citywide with a note (QA-449)", () => {
    const out = readChain("neighborhoods with high evictions excluding the bronx", false, "partial");
    expect(out ? serializeChain(out.chain).chain : "none").toBe("evictions:d:above");
    expect(out?.chain.scope).toEqual({ kind: "city" });
    expect(out?.left).toEqual(["excluding the bronx"]);
    expect(read("neighborhoods with high evictions excluding the bronx")).toBe("none");
  });

  test("everyday wording for evictions and cold, and a bottom count (QA-450, QA-451)", () => {
    expect(read("where are people freezing and getting evicted")).toBe(
      "auto city 311x.heat-hot-water:d:above~evictions:d:any",
    );
    const bottom = readChain("show the bottom 10 neighborhoods for street trees", true);
    expect(bottom ? serializeChain(bottom.chain).chain : "none").toBe("trees:d:bottom:10");
    expect(read("where are rats and evictions related")).toBe("auto city rodents~evictions");
  });
});

describe("film review readings", () => {
  test("'both run above the city' cuts every measure named", () => {
    expect(read("zip codes where heat complaints and rats both run above the city")).toBe(
      "zip city 311x.heat-hot-water:d:above~rodents:d:above",
    );
    expect(read("neighborhoods where rats and evictions both remain below the city average")).toBe(
      "nta city rodents:d:below~evictions:d:below",
    );
  });
});

describe("round 77 readings", () => {
  test("formal sides: exceed, elevated, above-median, shared above-average (QA-453)", () => {
    expect(read("zip codes where shootings and felony assaults both exceed the citywide rate")).toBe(
      "zip city shootings:d:above~crimetypes.felony-assault:d:above",
    );
    expect(read("neighborhoods with elevated pedestrian injuries and below-median income")).toBe(
      "nta city collisions.pedestrians_injured:d:above~acs.median_household_income:d:below",
    );
    expect(read("neighborhoods with above-average heat complaints and HPD violations")).toBe(
      "nta city 311x.heat-hot-water:d:above~hpd:d:above",
    );
  });

  test("a part of a borough or a level a stack doesn't hold is said in the note (QA-457)", () => {
    const up = readChain("upper manhattan neighborhoods with rats and evictions", false, "partial");
    expect(up?.left).toEqual(["upper"]);
    expect(up?.chain.scope).toEqual({ kind: "borough", id: "36061" });
  });
});

describe("a where-question that says more or less cuts (demo #13)", () => {
  test("more and less against the city's rate; a plain where keeps any", () => {
    expect(read("where are there more shootings and less income in the bronx")).toBe(
      "auto borough:36005 shootings:d:above~acs.median_household_income:d:below",
    );
    expect(read("where are the most rats and evictions")).toBe("auto city rodents:d:above~evictions:d:above");
    expect(read("where is it cold inside, and where are the rats?")).toBe(
      "auto city 311x.heat-hot-water:d:above~rodents:d:any",
    );
  });
});

describe("any as a rule (QA-467)", () => {
  test("any, some and at least one keep the areas that have some", () => {
    expect(read("zip codes with rats and any shootings")).toBe("zip city rodents~shootings:d:any");
    expect(read("zip codes with high rent and at least one shooting")).toBe("zip city rent:d:above~shootings:d:any");
    expect(read("neighborhoods without any shootings and rats")).toBe("nta city shootings:d:none~rodents");
  });
});

describe("round 85: against the city, lists, borough typos", () => {
  test("more or fewer X than the city cuts against the city's rate (QA-470)", () => {
    expect(read("brooklyn zips with more heat complaints than the city")).toBe("zip borough:36047 311x.heat-hot-water:d:above");
    expect(read("neighborhoods with fewer rats than the citywide rate")).toBe("nta city rodents:d:below");
    expect(read("zip codes with fewer than 5 liquor stores and rats")).toBe("zip city liquor.liquor-store:raw:le:4~rodents");
  });
  test("a side before a list is every listed measure's (QA-471)", () => {
    expect(read("zip codes with lots of heat complaints, rats and evictions")).toBe(
      "zip city 311x.heat-hot-water:d:above~rodents:d:above~evictions:d:above",
    );
  });
  test("a borough's name with one letter changed (QA-473)", () => {
    expect(read("brooklin zip codes with rats and evictions")).toBe("zip borough:36047 rodents~evictions");
  });
});

describe("round 86: against average, a place left out", () => {
  test("more X than average cuts against the city (QA-475)", () => {
    expect(read("zip codes with more pedestrian injuries than average")).toBe("zip city collisions.pedestrians_injured:d:above");
  });
  test("excluding a neighborhood is said in the note, not dropped (QA-477)", () => {
    const got = readChain("brooklyn neighborhoods with more heat complaints than the city excluding williamsburg", false, "partial");
    expect(got?.left).toEqual(["excluding williamsburg"]);
    expect(got?.chain.scope).toEqual({ kind: "borough", id: "36047" });
  });

  test("a side after one measure stays with it in a list of three (QA-482)", () => {
    const keeps = (q: string) => readChain(q)?.chain.steps.map((s) => s.keep);
    expect(keeps("manhattan neighborhoods with more heat complaints than the city, fewer evictions and high rent")).toEqual(["above", "below", "above"]);
    expect(keeps("neighborhoods with more rats than the city, more heat complaints than the city and lower income")).toEqual(["above", "above", "below"]);
    expect(keeps("neighborhoods with rats above average, least income")).toEqual(["above", "below"]);
    expect(keeps("zip codes with above average rats and evictions")).toEqual(["above", "above"]);
  });

  test("rent stabilized is never read as median rent (demo #16)", () => {
    expect(readChain("which neighborhoods lost the most rent stabilized apartments and have more evictions")).toBeUndefined();
  });
  test("bad or serious problems cut above the city", () => {
    const keeps = (q: string) => readChain(q)?.chain.steps.map((st) => st.keep);
    expect(keeps("show me places with bad heat problems and low income in brooklyn")).toEqual(["above", "below"]);
    expect(keeps("zip codes with serious rat problems and high rent")).toEqual(["above", "above"]);
  });
});
