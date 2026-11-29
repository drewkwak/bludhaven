import { expect, test } from "bun:test";
import { busiestHref, laneHref, layerLaneHref } from "../src/features/dossier/links";

test("a clicked count opens the building page on its lane", () => {
  expect(laneHref("3018520001", "hpdcomp")).toBe("/b/3018520001#lane-hpdcomp");
  expect(laneHref("3018520001", "hpdviol:C")).toBe("/b/3018520001#lane-hpdviol-c");
  expect(laneHref("3018520001", "rodent:active")).toBe("/b/3018520001#lane-rodent");
  expect(laneHref("3018520001", "311:Noise")).toBe("/b/3018520001#lane-311");
  expect(laneHref("3018520001", "sales.usd")).toBe("/b/3018520001#lane-sales");
  expect(laneHref("3018520001", "nothing")).toBe("/b/3018520001#strip");
  expect(laneHref("3018520001")).toBe("/b/3018520001#strip");
});

test("a map layer opens its building lane, else the whole strip (QA-49)", () => {
  expect(layerLaneHref("3018520001", "hpd")).toBe("/b/3018520001#lane-hpdviol");
  expect(layerLaneHref("3018520001", "rodents")).toBe("/b/3018520001#lane-rodent");
  expect(layerLaneHref("3018520001", "nypd")).toBe("/b/3018520001#strip");
});

test("a most-active building opens on the records behind its number (QA-49)", () => {
  expect(busiestHref("3018050027", 282)).toBe("/b/3018050027#lane-hpdviol");
  expect(busiestHref("3018050027", 0)).toBe("/b/3018050027#strip");
});
