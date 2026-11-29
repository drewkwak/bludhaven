import { expect, test } from "bun:test";
import { isResidentialNta } from "../src/lib/rates";

test("homes count, parks, airports, cemeteries and Rikers do not", () => {
  expect(["BK0101", "MN0604", "QN0101", "BX1001", "SI0302"].every(isResidentialNta)).toBe(true);
  expect(["QN0151", "QN8081", "QN8381", "BK1771", "MN6491", "BK5561", "SI9561"].some(isResidentialNta)).toBe(false);
});

test("rankings keep tracts and ZIPs, and drop non-residential neighborhoods", async () => {
  const { rankablePlace } = await import("../src/lib/view");
  expect(rankablePlace("tract", "36081017901")).toBe(true);
  expect(rankablePlace("zip", "11104")).toBe(true);
  expect(rankablePlace("nta", "QN0201")).toBe(true);
  expect(["QN0161", "QN0261", "QN8081", "BK0261"].some((id) => rankablePlace("nta", id))).toBe(false);
});
