import { expect, test } from "bun:test";
import { addressChoice } from "../src/lib/addressWords";

test("an address choice reads the same whichever index it came from", () => {
  expect(addressChoice("350 5 Ave, Manhattan 10118")).toBe("350 5th Avenue, Manhattan");
  expect(addressChoice("350 5 AVENUE, Brooklyn, NY, USA", "Brooklyn")).toBe("350 5th Avenue, Brooklyn");
  expect(addressChoice("10 Richmond Ter, Staten Island 10301")).toBe("10 Richmond Terrace, Staten Island");
});
