import { expect, test } from "bun:test";
import { titleCase } from "../src/features/place/failing";

test("a numbered street gets its ordinal; a house number never does", () => {
  expect(titleCase("240 1 AVENUE")).toBe("240 1st Avenue");
  expect(titleCase("30-12 31 STREET")).toBe("30-12 31st Street");
  expect(titleCase("100 WEST 112 STREET")).toBe("100 West 112th Street");
  expect(titleCase("11 EAST 13 ST")).toBe("11 East 13th St");
  expect(titleCase("2 AVENUE OF THE AMERICAS")).toBe("2 Avenue Of The Americas");
  expect(titleCase("1 BROADWAY")).toBe("1 Broadway");
  expect(titleCase("Already Cased 1 Avenue")).toBe("Already Cased 1 Avenue");
});
