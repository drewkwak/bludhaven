import { expect, test } from "bun:test";
import { groupName, sharedName } from "../src/lib/ntaName";

test("several neighborhoods are named as people say them (QA-262)", () => {
  expect(groupName(["Astoria (North)-Ditmars-Steinway", "Astoria (Central)", "Astoria (East)-Woodside (North)"])).toBe(
    "Astoria",
  );
  expect(groupName(["Bedford-Stuyvesant (West)", "Bedford-Stuyvesant (East)"])).toBe("Bedford-Stuyvesant");
  expect(groupName(["Harlem (South)", "Harlem (North)"])).toBe("Harlem");
  expect(groupName(["Bushwick (West)", "Williamsburg"])).toBe("Bushwick (West) and Williamsburg");
  expect(sharedName(["East Harlem (South)", "East Village"])).toBeUndefined();
  expect(groupName(["Astoria (Central)"])).toBe("Astoria");
});

test("an Old part goes by the place's name (QA-262)", () => {
  expect(
    sharedName([
      "Astoria (North)-Ditmars-Steinway",
      "Old Astoria-Hallets Point",
      "Astoria (Central)",
      "Astoria (East)-Woodside (North)",
    ]),
  ).toBe("Astoria");
});
