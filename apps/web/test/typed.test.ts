import { expect, test } from "bun:test";
import { keepTyped, typedAs } from "../src/lib/typed";

test("a follow-up keeps the words typed for the question it was read as", () => {
  keepTyped("most noise complaints in Corona, by race", "by race in these tracts", "most noise complaints in Corona");
  expect(typedAs("most noise complaints in Corona, by race")).toEqual({
    typed: "by race in these tracts",
    after: "most noise complaints in Corona",
  });
  keepTyped("rats in Harlem", "rats in Harlem");
  expect(typedAs("rats in Harlem")).toBeUndefined();
  expect(typedAs(undefined)).toBeUndefined();
});
