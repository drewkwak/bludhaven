import { expect, test } from "bun:test";
import { tryParts } from "../src/lib/noteTries";

test("a note's suggested searches are picked out to run on a tap (QA-354)", () => {
  expect(tryParts(`Pier has no one neighbor's noise. Try "noise in bushwick".`)).toEqual([
    "Pier has no one neighbor's noise. Try ",
    { q: "noise in bushwick" },
    ".",
  ]);
  expect(tryParts(`Couldn't read "joes". Try "pizza clean".`)).toEqual([
    `Couldn't read "joes". Try `,
    { q: "pizza clean" },
    ".",
  ]);
  expect(tryParts("No match for 1 Main St.")).toEqual(["No match for 1 Main St."]);
});
