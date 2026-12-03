// "a" or "an" by sound on the building page's first line (spot-check, Nov 30: "an one-family home").
import { expect, test } from "bun:test";
import { article } from "../src/lib/article";

test("a or an by sound", () => {
  expect(article("one-family home")).toBe("a");
  expect(article("unit")).toBe("a");
  expect(article("apartment building")).toBe("an");
  expect(article("elevator building")).toBe("an");
  expect(article("two-family home")).toBe("a");
  expect(article("office building")).toBe("an");
});
