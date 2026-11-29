import { expect, test } from "bun:test";
import { isResidentialNta } from "../src/lib/residential";

test("homes count, parks, airports, cemeteries and Rikers do not", () => {
  expect(["BK0101", "MN0604", "QN0101", "BX1001", "SI0302"].every(isResidentialNta)).toBe(true);
  expect(["QN0151", "QN8081", "QN8381", "BK1771", "MN6491", "BK5561", "SI9561"].some(isResidentialNta)).toBe(false);
});
