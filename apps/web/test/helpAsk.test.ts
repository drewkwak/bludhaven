import { describe, expect, test } from "bun:test";
import { HELP_KINDS } from "@bludhaven/schema/help";
import { ASKABLE, helpKindsOf, helpMapHref, nearMe, roughly, helpAlone } from "../src/lib/helpAsk";
import { kindsFromHash } from "../src/lib/help";

test("every Help kind can be asked for, and the link opens on those kinds", () => {
  expect([...ASKABLE].sort()).toEqual([...HELP_KINDS].sort());
  const href = helpMapHref(["food", "shelter"]);
  expect([...kindsFromHash(href.slice(href.indexOf("#")))]).toEqual([
    HELP_KINDS.indexOf("food"),
    HELP_KINDS.indexOf("shelter"),
  ]);
});

test("questions for food help", () => {
  for (const q of [
    "food pantry near me",
    "soup kitchen in Bushwick",
    "free food near Grand Central",
    "food pantries in the Bronx",
    "where can I get food",
    "I'm hungry",
    "free meals Harlem",
    "food bank",
  ])
    expect(helpKindsOf(q)).toEqual(["food"]);
});

test("other kinds, and two at once", () => {
  expect(helpKindsOf("homeless shelter in the Bronx")).toEqual(["shelter"]);
  expect(helpKindsOf("free wifi near Union Square")).toEqual(["wifi"]);
  expect(helpKindsOf("snap office near me")).toEqual(["benefits"]);
  expect(helpKindsOf("free clinic in Queens")).toEqual(["health"]);
  expect(helpKindsOf("free legal aid for tenants")).toEqual(["legal"]);
  expect(helpKindsOf("bathroom near Union Square")).toEqual(["restrooms"]);
  expect(helpKindsOf("pet food pantry")).toEqual(["pets"]);
  expect(helpKindsOf("animal shelter")).toEqual(["pets"]);
  expect(helpKindsOf("soup kitchen or shelter tonight")).toEqual(["food", "shelter"]);
});

test("questions about homes, shops and other shelters aren't help", () => {
  for (const q of [
    "apartment with a walk-in pantry",
    "2 bath apartment in Stuy Town",
    "how many bathrooms does 350 5th Ave have",
    "restaurants that failed inspection near me",
    "bus shelter on 5th Ave",
    "rent near Union Square",
    "kitchen in my apartment",
  ])
    expect(helpKindsOf(q)).toEqual([]);
});

test("near me, and the layer's link", () => {
  expect(nearMe("food pantry near me")).toBe(true);
  expect(nearMe("closest soup kitchen")).toBe(true);
  expect(nearMe("soup kitchen in Bushwick")).toBe(false);
  expect(roughly(-73.98573)).toBe(-73.986);
  expect(helpMapHref(["food"])).toBe("/?explore=1&layers=boro,help#hk=food");
  expect(helpMapHref(["food", "shelter"], { lon: -73.9772, lat: 40.7527 })).toBe(
    "/?explore=1&layers=boro,help&z=15.50/40.7527/-73.9772#hk=food,shelter",
  );
});

describe("help with no kind named", () => {
  test("bare help asks for every kind", () => {
    for (const t of ["help", "I need help", "free help near me", "where can I get help?"]) expect(helpAlone(t)).toBe(true);
    for (const t of ["help me find rent in Astoria", "helpful landlords", "help desk inc"]) expect(helpAlone(t)).toBe(false);
  });
});

test("free help asks for every kind, and its link leaves the kinds unfiltered", () => {
  expect(helpKindsOf("free help near Union Square")).toEqual([...ASKABLE]);
  expect(helpMapHref([...ASKABLE])).not.toContain("#hk=");
  expect(helpMapHref(["food"])).toContain("#hk=food");
});

test("the place a question named rides in the hash", () => {
  expect(helpMapHref(["wifi"], { lon: -73.8335, lat: 40.7601, zoom: 15, name: "Flushing-Willets Point" })).toBe(
    "/?explore=1&layers=boro,help&z=15.00/40.7601/-73.8335#hk=wifi&hn=Flushing-Willets%20Point",
  );
  expect(helpMapHref([...ASKABLE], { lon: -73.87, lat: 40.86, zoom: 13, name: "Bronx" })).toMatch(/#hn=Bronx$/);
});

test("a neighborhood the question names wins over the place-name index", async () => {
  const { helpHref } = await import("../src/lib/helpAsk");
  const boot = { root: { datasets: { placenames: { version: "x" } } } } as never;
  const href = await helpHref(boot, "free wifi in Flushing", ["wifi"], {
    areaAt: () => ({ lon: -73.8335, lat: 40.7601, zoom: 15, name: "Flushing-Willets Point" }),
  });
  expect(href).toContain("z=15.00/40.7601/-73.8335");
});

test("a doctor or lawyer asked for at no cost is free help, however it's worded", () => {
  expect(helpKindsOf("where can I see a doctor for free in Harlem")).toEqual(["health"]);
  expect(helpKindsOf("dentist without insurance in Flushing")).toEqual(["health"]);
  expect(helpKindsOf("I can't afford a lawyer for housing court")).toEqual(["legal"]);
  // Without a word about cost, a doctor is not a free help question.
  expect(helpKindsOf("best doctor in Harlem")).toEqual([]);
  expect(helpKindsOf("carefree clinic hours")).toEqual([]);
});
