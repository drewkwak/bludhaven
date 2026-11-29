import { expect, test } from "bun:test";
import { laneHref } from "../src/features/dossier/links";

test("a clicked count opens the building page on its lane", () => {
  expect(laneHref("3018200038", "hpdcomp")).toBe("/b/3018200038#lane-hpdcomp");
  expect(laneHref("3018200038", "hpdviol:C")).toBe("/b/3018200038#lane-hpdviol-c");
  expect(laneHref("3018200038", "rodent:active")).toBe("/b/3018200038#lane-rodent");
  expect(laneHref("3018200038", "311:Noise")).toBe("/b/3018200038#lane-311");
  expect(laneHref("3018200038", "sales.usd")).toBe("/b/3018200038#lane-sales");
  expect(laneHref("3018200038", "nothing")).toBe("/b/3018200038#strip");
  expect(laneHref("3018200038")).toBe("/b/3018200038#strip");
});
