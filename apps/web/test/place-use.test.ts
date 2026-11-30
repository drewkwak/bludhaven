// Parks, airports and cemeteries say what they are, so a blank rent or a busy count has a reason.
import { expect, test } from "bun:test";
import { ntaUse, placeUse } from "../src/lib/view";

test("non-residential neighborhood codes name their use", () => {
  expect(ntaUse("MN6491")).toBe("a park");
  expect(ntaUse("QN8381")).toBe("an airport");
  expect(ntaUse("QN8071")).toBe("a cemetery");
  expect(ntaUse("BX0151")).toBe("Rikers Island, a jail");
  expect(ntaUse("BK0261")).toMatch(/aren't homes/);
  expect(ntaUse("BK0101")).toBeUndefined();
});

test("a tract takes its neighborhood's use; a ZIP code has none", () => {
  const places = {
    tract: {
      "36061014300": ["Census tract 143", "MN6491", "Manhattan", 0, 0],
      "36047026900": ["Census tract 269", "BK0101", "Brooklyn", 0, 0],
    },
  };
  expect(placeUse("tract", "36061014300", places)).toBe("a park");
  expect(placeUse("tract", "36047026900", places)).toBeUndefined();
  expect(placeUse("nta", "QN8381")).toBe("an airport");
  expect(placeUse("zip", "11430", places)).toBeUndefined();
  expect(placeUse("tract", "99999999999", places)).toBeUndefined();
});
