import { expect, test } from "bun:test";
import { blocked, tokens } from "./private";

test("tokens fold street words and keep the id shapes the list covers", () => {
  expect(tokens("See 12 Main Street, lot 1000010001, at -73.98765,40.1234")).toEqual(
    expect.arrayContaining(["12 main st", "1000010001", "-73.9876", "40.1234"]),
  );
});

test("ordinary text and the replacement example building pass", () => {
  expect(blocked("475 Tompkins Ave, lot 3018520001, Example Owner LLC")).toBe(false);
  expect(blocked("350 5th Avenue")).toBe(false);
});
