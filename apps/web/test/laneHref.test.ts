import { expect, test } from "bun:test";
import { busiestHref, laneHref, layerLaneHref } from "../src/features/dossier/links";

test("a clicked count opens the building page on its lane", () => {
  expect(laneHref("1009720001", "hpdcomp")).toBe("/b/1009720001#lane-hpdcomp");
  expect(laneHref("1009720001", "hpdviol:C")).toBe("/b/1009720001#lane-hpdviol-c");
  expect(laneHref("1009720001", "rodent:active")).toBe("/b/1009720001#lane-rodent");
  expect(laneHref("1009720001", "311:Noise")).toBe("/b/1009720001#lane-311");
  expect(laneHref("1009720001", "sales.usd")).toBe("/b/1009720001#lane-sales");
  expect(laneHref("1009720001", "nothing")).toBe("/b/1009720001#strip");
  expect(laneHref("1009720001")).toBe("/b/1009720001#strip");
});

test("a map layer opens its building lane, else the whole strip (QA-49)", () => {
  expect(layerLaneHref("1009720001", "hpd")).toBe("/b/1009720001#lane-hpdviol");
  expect(layerLaneHref("1009720001", "rodents")).toBe("/b/1009720001#lane-rodent");
  expect(layerLaneHref("1009720001", "nypd")).toBe("/b/1009720001#strip");
});

test("a most-active building opens on the records behind its number (QA-49)", () => {
  expect(busiestHref("1008350041", 282)).toBe("/b/1008350041#lane-hpdviol");
  expect(busiestHref("1008350041", 0)).toBe("/b/1008350041#strip");
});
