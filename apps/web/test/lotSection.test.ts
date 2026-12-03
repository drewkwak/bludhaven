import { expect, test } from "bun:test";
import { homeViewAt, lotSection, sectionHere } from "../src/lib/lotSection";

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

test("what is around a building opens the home view, led by the part asked about", () => {
  expect(homeViewAt("does 350 5th Ave flood")).toBe("flood");
  expect(homeViewAt("what schools are near 350 5th Ave")).toBe("schools");
  expect(homeViewAt("noise complaints at 350 5th Ave")).toBe("noise");
  expect(homeViewAt("crime near 350 5th Ave")).toBe("safety");
  expect(homeViewAt("subway near 350 5th Ave")).toBe("");
  // The building's own records stay on its page.
  expect(homeViewAt("violations at 350 5th Ave")).toBeNull();
  expect(homeViewAt("who owns 350 5th Ave")).toBeNull();
  expect(lotSection("violations at 350 5th Ave")).toBe("strip");
});
