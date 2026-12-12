import { describe, expect, test, afterAll } from "bun:test";
import { HELP_FLAG, HELP_KINDS, type HelpSet } from "@bludhaven/schema/help";
import { hashWithKinds, HELP_ID, helpFeatures, helpPoints, helpText, helpTimeOf, kindsFromHash, nearestHelp, RESTROOMS } from "../src/lib/help";
import { ASKABLE, helpKindsOf, helpMapHref, nearMe, roughly, helpAlone } from "../src/lib/helpAsk";
import { awayLabel, onScreen, waysFor } from "../src/lib/helpWays";
import { walkMinutes } from "../src/lib/subway";

describe("help", () => {
  const set: HelpSet = {
    v: 1,
    subs: ["LinkNYC", "SNAP center"],
    srcs: [{ id: "tc6u-8rnp", agency: "HRA", name: "HRA SNAP centers", url: "u", as_of: "2026-07-01" }],
    rows: [
      [
        -73.99,
        40.75,
        3,
        1,
        "Crotona SNAP Center",
        null,
        null,
        null,
        [
          {
            what: null,
            week: [[], [[510, 1020]], [[510, 1020]], [[510, 1020]], [[510, 1020]], [[510, 1020]], []],
            nth: null,
          },
        ],
        null,
        null,
        0,
        0,
      ],
      [
        -73.991,
        40.751,
        4,
        0,
        "LinkNYC, 5th Ave",
        null,
        null,
        null,
        null,
        null,
        null,
        HELP_FLAG.always | HELP_FLAG.small,
        0,
      ],
    ],
  };
  // Monday, December 1, 2026, 10 AM.
  const at = helpTimeOf({ day: "2026-12-01", dow: 1, min: 600 });

  test("the wall clock carries the date and the month's length", () => {
    expect(at).toEqual({ dow: 1, min: 600, month: 12, date: 1, dim: 31 });
    expect(helpTimeOf({ day: "2026-02-10", dow: 2, min: 0 }).dim).toBe(28);
  });

  test("points: help rows numbered after the restrooms, with state in words", () => {
    const ps = helpPoints(set, null, at);
    expect(ps.map((p) => [p.id, p.tone, p.state, p.small])).toEqual([
      [HELP_ID, 0, "Open now · until 5 PM", false],
      [HELP_ID + 1, 0, "Open 24 hours", true],
    ]);
    expect(helpText({ s: "closed", opens: { days: 3, dow: 4, min: 510, what: "Pantry" } }, at)).toBe(
      "Closed now · opens Thu 8:30 AM (pantry)",
    );
    expect(helpText({ s: "unknown" }, at)).toBe("Hours not listed");
    expect(helpText({ s: "closed", opens: { days: 9, dow: 3, min: 600, what: null } }, at)).toBe(
      "Closed now · opens Wed Dec 10, 10 AM",
    );
  });

  test("features and the nearest list follow the kinds switched on; kiosks stay off the list", () => {
    const ps = helpPoints(set, null, at);
    expect(helpFeatures(ps, new Set([3])).features.length).toBe(1);
    expect(nearestHelp(ps, new Set([3, 4]), [-73.99, 40.75]).map((x) => x.p.name)).toEqual(["Crotona SNAP Center"]);
  });

  test("kinds in the hash", () => {
    expect([...kindsFromHash("#hk=food,wifi")]).toEqual([0, 4]);
    expect(kindsFromHash("").size).toBe(HELP_KINDS.length);
    expect(kindsFromHash("#hk=nonsense").size).toBe(HELP_KINDS.length);
    expect(hashWithKinds("#rr=1,2", new Set([RESTROOMS]))).toBe("#rr=1,2&hk=restrooms");
    expect(hashWithKinds("#hk=food", new Set(HELP_KINDS.map((_, i) => i)))).toBe("");
  });

  test("the box that takes in a spot and the nearest places", async () => {
    const { boxAround } = await import("../src/lib/help");
    expect(boxAround([-73.977, 40.752], [[-73.99, 40.75], [-73.97, 40.76]])).toEqual([-73.99, 40.75, -73.97, 40.76]);
  });

  test("the named place from the link", async () => {
    const { nameFromHash } = await import("../src/lib/helpKinds");
    expect(nameFromHash("#hk=wifi&hn=Flushing-Willets%20Point")).toBe("Flushing-Willets Point");
    expect(nameFromHash("#hk=wifi")).toBeUndefined();
    expect(nameFromHash("#hn=%E0%A4%A")).toBeUndefined();
  });
});

describe("helpAsk", () => {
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
});

describe("helpKindsLink", () => {
  const had = Object.getOwnPropertyDescriptor(globalThis, "location");
  const at = { hash: "", pathname: "/", search: "" };
  Object.defineProperty(globalThis, "location", { value: at, configurable: true });
  afterAll(() => {
    if (had) Object.defineProperty(globalThis, "location", had);
    else delete (globalThis as { location?: unknown }).location;
  });

  test("a link's kinds win over the kinds read before it", async () => {
    const { currentHelpKinds } = await import("../src/features/help/kinds");
    at.hash = "#hk=shelter";
    expect([...currentHelpKinds()]).toEqual([HELP_KINDS.indexOf("shelter")]);
    at.hash = "#hk=legal";
    expect([...currentHelpKinds()]).toEqual([HELP_KINDS.indexOf("legal")]);
    // Unchanged, the same set comes back, as React's store needs.
    expect(currentHelpKinds()).toBe(currentHelpKinds());
  });
});

describe("helpWays", () => {
  test("ways in show when the reader narrows to shelter or legal", () => {
    expect(waysFor(["shelter"], 7).map((w) => w.title)).toEqual(["Shelter: where to go tonight"]);
    expect(waysFor(["legal", "food"], 7).length).toBe(1);
    expect(waysFor(["food", "shelter", "legal"], 7)).toEqual([]);
    expect(waysFor(["food"], 7)).toEqual([]);
  });

  test("far places show a distance, not a walk", () => {
    expect(awayLabel(800, walkMinutes)).toBe("13 min");
    expect(awayLabel(6200, walkMinutes)).toBe("6.2 km");
  });

  test("the spot a fit framed stays the list's spot while it is on screen", () => {
    // "Shelter in the Bronx" fits the Bronx and Midtown: the view moves to about 125th St at z10.7.
    const bronx: [number, number] = [-73.865, 40.845];
    expect(onScreen(bronx, { lon: -73.9302, lat: 40.8026, zoom: 10.68 })).toBe(true);
    // Panned away to Brooklyn at street level, the map's middle takes over again.
    expect(onScreen(bronx, { lon: -73.95, lat: 40.68, zoom: 15 })).toBe(false);
  });
});
