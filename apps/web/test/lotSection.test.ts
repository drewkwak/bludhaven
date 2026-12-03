import { expect, test } from "bun:test";
import { lotSection, sectionHere } from "../src/lib/lotSection";

test("a building's own page answers what one of its sections shows in full", () => {
  expect(sectionHere("internet?")).toBe("utilities");
  expect(sectionHere("what internet can I get")).toBe("utilities");
  expect(sectionHere("is there fiber in the building")).toBe("utilities");
  expect(sectionHere("who owns it")).toBe("network");
  expect(sectionHere("when was this building sold")).toBe("sales");
  expect(sectionHere("is it rent stabilized")).toBe("stabilized");
});

test("another place, the city, a count or a verdict goes to the workspace", () => {
  expect(sectionHere("landlords in bushwick")).toBeUndefined();
  expect(sectionHere("internet in 10001")).toBeUndefined();
  expect(sectionHere("who owns 350 5th ave")).toBeUndefined();
  expect(sectionHere("worst landlords in the city")).toBeUndefined();
  expect(sectionHere("how many bedbugs")).toBeUndefined();
  expect(sectionHere("rent in astoria")).toBeUndefined();
  expect(sectionHere("is it noisy")).toBeUndefined();
});

test("the workspace opens the same sections", () => {
  expect(lotSection("internet?")).toBe("utilities");
  expect(lotSection("bedbugs")).toBe("strip");
  expect(lotSection("what's it like")).toBe("home-report");
});
