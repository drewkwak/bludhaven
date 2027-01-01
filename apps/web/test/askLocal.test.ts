import { describe, expect, test } from "bun:test";
import { addressesIn, homeNameIn, ownHomeProblem, lotFactAsked, lotHref, lotPlan, environmentQuery, intersectionQuery, lotQuery, precinctQuery, responseQuery, safetyQuery, thisLandlordMeasure } from "../src/lib/askLocal";
import { multiRanked } from "../src/lib/profileRef";

describe("building questions without a model", () => {
  test("addresses", () => {
    expect(addressesIn("Is 123 Main St a good building to rent in?")).toEqual(["123 Main St"]);
    expect(addressesIn("Compare 350 5th Ave and 300 Jefferson Ave")).toEqual(["350 5th Ave", "300 Jefferson Ave"]);
    expect(addressesIn("evictions at 30-12 31st Street in Astoria")).toEqual(["30-12 31st Street"]);
    expect(addressesIn("who owns 1 Broadway")).toEqual(["1 Broadway"]);
    expect(addressesIn("650 W 42nd St heat complaints")).toEqual(["650 W 42nd St"]);
    expect(addressesIn("rent from 2019 to 2024 in Harlem")).toEqual([]);
    expect(addressesIn("Where are the most 311 complaints about noise?")).toEqual([]);
    expect(addressesIn("311 complaints on Main St")).toEqual([]);
  });
  test("plans", () => {
    expect(lotPlan("Compare 350 5th Ave and 300 Jefferson Ave", undefined)).toEqual({ addresses: ["350 5th Ave", "300 Jefferson Ave"] });
    expect(lotPlan("How many evictions has this building had?", "3018350041")).toEqual({ bbls: ["3018350041"] });
    expect(lotPlan("How many evictions has this building had?", undefined)).toBeUndefined();
    expect(lotPlan("Where is rent rising fastest?", "3018350041")).toBeUndefined();
    expect(lotPlan("How far is the nearest subway?", "3018350041")).toEqual({ bbls: ["3018350041"] });
    expect(lotQuery(["1", "2"]).op).toBe("compare");
    expect(lotQuery(["1"])).toMatchObject({ op: "profile", entities: [{ kind: "lot", id: "1" }], measures: [{ preset: "home" }] });
  });
});

describe("landlord questions", () => {
  test("measure by words", async () => {
    const { landlordMeasure } = await import("../src/lib/askLocal");
    expect(landlordMeasure("Worst landlords in NYC")).toBe("hpdviol");
    expect(landlordMeasure("Which landlords file the most evictions?")).toBe("evict");
    expect(landlordMeasure("Which landlords are sued most in housing court?")).toBe("litig");
    expect(landlordMeasure("Does this landlord have a lot of violations?")).toBeUndefined();
    // Heat complaints are their own measure, and a borough named keeps the ranking there.
    expect(landlordMeasure("worst landlords in the bronx with the most heat complaints")).toBe("heat");
    const { landlordBorough, landlordQuery } = await import("../src/lib/askLocal");
    expect(landlordQuery("heat", landlordBorough("worst landlords in the bronx with the most heat complaints")).entities).toEqual([{ kind: "borough", id: "36005" }]);
    expect(landlordBorough("worst landlords in NYC")).toBeUndefined();
    expect(landlordMeasure("Where is rent rising fastest?")).toBeUndefined();
  });
});

describe("lotHref", () => {
  const home = "/compare?e=lot%3A3018350041";
  test("opens the building page at the section that answers", () => {
    expect(lotHref("Who owns this building, and what else do they own?", "3018350041", home)).toBe("/b/3018350041#network");
    expect(lotHref("What did this building last sell for?", "3018350041", home)).toBe("/b/3018350041#sales");
    expect(lotHref("Are there bedbug reports at this address?", "3018350041", home)).toBe("/b/3018350041#strip");
    expect(lotHref("Is 123 Main St a good building to rent in?", "3018350041", home)).toBe("/b/3018350041#home-report");
  });
  test("opens the home view for what is around the building", () => {
    expect(lotHref("Is this block in a flood zone?", "3018350041", home)).toBe(`${home}&at=flood`);
    expect(lotHref("What school zone is this address in?", "3018350041", home)).toBe(`${home}&at=schools`);
    expect(lotHref("Which schools is 12 Elm St zoned for?", "3018350041", "/compare")).toBe("/compare?at=schools");
    // Noise and safety lead with their section (QA-201).
    expect(lotHref("How noisy is this block at night?", "3018350041", home)).toBe(`${home}&at=noise`);
    expect(lotHref("is it noisy", "3018350041", home)).toBe(`${home}&at=noise`);
    expect(lotHref("is it safe around here?", "3018350041", home)).toBe(`${home}&at=safety`);
    expect(lotHref("How far is the subway?", "3018350041", home)).toBe(home);
  });
});

describe("thisLandlordMeasure", () => {
  test("asks about the landlord of the building on screen", () => {
    expect(thisLandlordMeasure("Does this landlord have a lot of violations?")).toBe("hpdviol");
    expect(thisLandlordMeasure("Does my landlord evict a lot of tenants?")).toBe("evict");
    expect(thisLandlordMeasure("Has the owner been taken to housing court?")).toBe("litig");
    expect(thisLandlordMeasure("Who owns this building, and what else do they own?")).toBeUndefined();
    expect(thisLandlordMeasure("Worst landlords in NYC")).toBeUndefined();
  });
});

describe("safety ranks", () => {
  test("ranks places on several measures per resident", () => {
    const q = safetyQuery("Safest neighborhoods for families")!;
    expect(q.op).toBe("rank");
    // Three ranked measures; for families, park land and schools ride beside.
    expect(q.measures.map((m) => ("dataset" in m ? m.dataset : ""))).toEqual(["nypd", "shootings", "collisions", "area", "schools"]);
    expect(safetyQuery("Safest neighborhoods")!.measures.length).toBe(3);
    expect(q.norm).toEqual({ kind: "per", denominator: "residents" });
    expect(multiRanked(q, "Safest neighborhoods for families")).toMatchObject({ dir: "low", level: "nta" });
    expect(multiRanked(q, "Most dangerous ZIP codes")).toMatchObject({ dir: "high", level: "zip" });
    expect(safetyQuery("Is my neighborhood safe?")).toBeUndefined();
    expect(safetyQuery("Where is rent rising fastest?")).toBeUndefined();
  });
});

describe("precinctQuery", () => {
  test("ranks precincts by the measure asked", () => {
    expect(precinctQuery("Which precincts have the most complaints?")?.measures).toEqual([{ dataset: "precincts", cat: "complaints" }]);
    expect(precinctQuery("Precincts with the most shootings")?.measures).toEqual([{ dataset: "precincts", cat: "shootings" }]);
    expect(precinctQuery("Which precinct has the most felonies?")?.measures).toEqual([{ dataset: "precincts", cat: "complaints-f" }]);
    expect(precinctQuery("What precinct is my building in?")).toBeUndefined();
  });
});

describe("environmentQuery", () => {
  test("air and heat by place", () => {
    expect(environmentQuery("Where is air quality worst?")?.measures).toEqual([{ dataset: "environment", cat: "pm25" }]);
    expect(environmentQuery("Hottest neighborhoods in summer")?.measures).toEqual([{ dataset: "environment", cat: "hvi" }]);
    expect(environmentQuery("Which areas have the most nitrogen dioxide?")?.measures).toEqual([{ dataset: "environment", cat: "no2" }]);
    expect(environmentQuery("air quality in mott haven")?.measures).toEqual([{ dataset: "environment", cat: "pm25" }]);
    expect(environmentQuery("is the air bad in bushwick")?.measures).toEqual([{ dataset: "environment", cat: "pm25" }]);
    expect(environmentQuery("indoor air quality complaints")).toBeUndefined();
    expect(environmentQuery("asthma and air quality")).toBeUndefined();
    expect(environmentQuery("Is the air quality bad in my neighborhood?")).toBeUndefined();
    expect(environmentQuery("Where is rent rising fastest?")).toBeUndefined();
  });
});

describe("intersectionQuery", () => {
  test("intersections by severity, pedestrians or cyclists", () => {
    expect(intersectionQuery("Most dangerous intersections in Queens")?.measures).toEqual([{ dataset: "intersections", cat: "severity" }]);
    expect(intersectionQuery("Where do cyclists get hit most?")?.measures).toEqual([{ dataset: "intersections", cat: "cyc" }]);
    expect(intersectionQuery("Where are pedestrians hit most?")?.measures).toEqual([{ dataset: "intersections", cat: "ped" }]);
    expect(intersectionQuery("Where can I park my bike?")).toBeUndefined();
    expect(intersectionQuery("Does a new bike lane reduce crashes?")).toBeUndefined();
    // A named borough is the answer's place (the map frames it; the Where chip names it).
    expect(intersectionQuery("Most dangerous intersections in Queens")?.entities).toEqual([{ kind: "borough", id: "36081" }]);
    expect(intersectionQuery("Where do cyclists get hit most?")?.entities).toEqual([]);
  });
});

describe("responseQuery", () => {
  test("311 time to close", () => {
    expect(responseQuery("Where do 311 complaints go unanswered longest?")?.measures).toEqual([{ dataset: "311x", cat: "days_open" }]);
    expect(responseQuery("Which neighborhoods wait longest for noise complaints to be closed?", [{ key: "noise", label: "Noise", total: 1 }, { key: "street-condition", label: "Street Condition", total: 1 }])?.measures).toEqual([{ dataset: "311x", cat: "days_open-noise" }]);
    expect(responseQuery("Where are the most 311 complaints about noise?")).toBeUndefined();
    expect(responseQuery("how long do loud music requests take to close", [{ key: "noise", label: "Noise", total: 1 }])?.measures).toEqual([{ dataset: "311x", cat: "days_open-noise" }]);
  });
});

describe("landlord follow-ups", () => {
  test("every follow-up the landlord answer offers routes to its own measure", async () => {
    const { landlordMeasure } = await import("../src/lib/askLocal");
    expect(landlordMeasure("which landlords have the most tenant complaints")).toBe("hpdcomp");
    expect(landlordMeasure("which landlords have the most housing court cases")).toBe("litig");
    expect(landlordMeasure("which landlords have the most evictions")).toBe("evict");
    expect(landlordMeasure("which landlords have the most dob violations")).toBe("dobviol");
    expect(landlordMeasure("which landlords have the most ecb violations")).toBe("ecb");
    expect(landlordMeasure("worst landlords by hpd violations")).toBe("hpdviol");
  });
});

describe("strange patterns and what changed", () => {
  test("weirdest pattern goes to the city's standouts; my neighborhood does not", async () => {
    const { strangeQuery, changedQuestion } = await import("../src/lib/askLocal");
    expect(strangeQuery("What's the weirdest pattern in the data?")?.measures[0]).toEqual({ dataset: "standouts" });
    expect(strangeQuery("show me something surprising")).toBeDefined();
    expect(strangeQuery("What's unusual about my neighborhood right now?")).toBeUndefined();
    expect(strangeQuery("rent in Astoria")).toBeUndefined();
    expect(changedQuestion("What changed in NYC this month?")).toBe(true);
    expect(changedQuestion("what's new")).toBe(true);
    expect(changedQuestion("has this building changed owners")).toBe(false);
  });
});

describe("nearest subway", () => {
  test("asks about the nearest station, not subway ridership", async () => {
    const { subwayQuestion, subwayQuery } = await import("../src/lib/askLocal");
    expect(subwayQuestion("How far is the nearest subway?")).toBe(true);
    expect(subwayQuestion("closest train station to this building")).toBe(true);
    expect(subwayQuestion("subway ridership by station")).toBe(false);
    expect(subwayQuery("1000010001").measures[0]).toEqual({ dataset: "transit", cat: "near" });
  });
  test("elevators, delays, crowds and next trains go to the building's Subway panel (QA-177)", async () => {
    const { subwayDetailQuestion, subwayQuestion, subwayHref } = await import("../src/lib/askLocal");
    expect(subwayDetailQuestion("how bad is the subway near 1 Stuyvesant Oval, are the elevators ever broken?")).toBe(true);
    expect(subwayDetailQuestion("is the train near here reliable")).toBe(true);
    expect(subwayDetailQuestion("when is the next train")).toBe(true);
    expect(subwayDetailQuestion("is the station wheelchair accessible")).toBe(true);
    expect(subwayDetailQuestion("How far is the nearest subway?")).toBe(false);
    expect(subwayDetailQuestion("does the building have a broken elevator")).toBe(false);
    expect(subwayDetailQuestion("subway ridership by station")).toBe(false);
    expect(subwayQuestion("How far is the nearest subway?")).toBe(true);
    expect(subwayHref("1009720001", "1 Stuyvesant Oval")).toBe("/b/1009720001?a=1+Stuyvesant+Oval#subway");
  });
});

describe("a fact about a lot, answered in a sentence", () => {
  test("who owns it, and its last sale", () => {
    expect(lotFactAsked("who owns 1 Stuyvesant Oval")).toBe("owner");
    expect(lotFactAsked("Who is the landlord of this building?")).toBe("owner");
    expect(lotFactAsked("What did this building last sell for?")).toBe("sale");
    expect(lotFactAsked("when was it last sold")).toBe("sale");
    // The network or the owner's record is a different question.
    expect(lotFactAsked("Who owns this building, and what else do they own?")).toBeUndefined();
    expect(lotFactAsked("does this landlord have a lot of violations")).toBeUndefined();
  });
});

describe("a problem in the asker's own home (QA-232)", () => {
  test("is a building question, with the home's name when one is given", () => {
    const q = "my heat doesn't work at Stuyvesant Town and the landlord ignores me, is this common there";
    expect(ownHomeProblem(q)).toBe(true);
    expect(homeNameIn(q)).toBe("Stuyvesant Town");
    expect(homeNameIn("we have no heat in Parkchester")).toBe("Parkchester");
    expect(homeNameIn("no heat in my apartment")).toBeUndefined();
  });
  test("a neighborhood's question is not", () => {
    expect(ownHomeProblem("is it safe in Bushwick")).toBe(false);
    expect(ownHomeProblem("heat complaints in Bushwick")).toBe(false);
  });
});
