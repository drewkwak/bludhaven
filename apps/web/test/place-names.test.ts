import { expect, test } from "bun:test";
import { placeList } from "../src/lib/placeNames";

test("a place split in parts reads as one place; different places compare (QA-93)", () => {
  expect(placeList(["Bushwick (West)", "Bushwick (East)"])).toBe("Bushwick");
  expect(placeList(["Astoria", "Sunnyside"])).toBe("Astoria vs Sunnyside");
  expect(placeList(["Astoria"])).toBe("Astoria");
});
