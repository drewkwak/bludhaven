// A model that says the app has no data it does hold (census race and origin, population, income)
// gets corrected before the message reaches the page.
import { expect, test } from "bun:test";
import { fixHeldClaim } from "../src/ask/guard";
import { countWords, rankHeadline } from "../src/lib/answer";

test("a false 'not in the data' about census figures is put right", () => {
  const got = fixHeldClaim("Ethnic demographic breakdown is not available in the data, so here are noise requests.");
  expect(got).toContain("shown beside it");
  expect(got).not.toContain("not available");
});

test("other messages pass through unchanged", () => {
  expect(fixHeldClaim("Noise requests by tract, 2025.")).toBe("Noise requests by tract, 2025.");
  expect(fixHeldClaim("Rent by floor is not available.")).toBe("Rent by floor is not available.");
  expect(fixHeldClaim(undefined)).toBeUndefined();
});

test("a ranked count names what it counts in plain order", () => {
  expect(countWords({ unit: "requests.noise", catLabel: "Noise" })).toBe("noise requests");
  expect(countWords({ unit: "requests" })).toBe("requests");
});

test("a garbled ranking headline falls back to a plain one; a good one is kept", () => {
  expect(rankHeadline("The {place} tracts for {measure} {place} {period}", "top")).toBe(
    "Highest {measure} in {place}: {top}, at {topValue} ({period}).",
  );
  expect(rankHeadline("{top} leads {place} on {measure}", "top")).toBe("{top} leads {place} on {measure}");
  expect(rankHeadline("Quietest: {bottom}", "bottom")).toBe("Quietest: {bottom}");
});
