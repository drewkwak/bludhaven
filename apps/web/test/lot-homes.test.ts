import { expect, test } from "bun:test";
import { rentsHomes } from "../src/features/place/lotHomes";

test("a rental verdict is offered unless the building is known to have no homes", () => {
  expect(rentsHomes(undefined)).toBe(true);
  expect(rentsHomes(120)).toBe(true);
  expect(rentsHomes(0)).toBe(false);
});
