import { expect, test } from "bun:test";
import { HELP_FLAG, HELP_KINDS, type HelpSet } from "@bludhaven/schema/help";
import {
  hashWithKinds,
  HELP_ID,
  helpFeatures,
  helpPoints,
  helpText,
  helpTimeOf,
  kindsFromHash,
  nearestHelp,
  RESTROOMS,
} from "../src/lib/help";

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
