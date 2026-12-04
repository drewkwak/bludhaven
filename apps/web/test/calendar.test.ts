import { expect, test } from "bun:test";
import { nyYear } from "../src/lib/calendar";

test("the year is New York's: New Year's Eve evening there is already the next year in UTC", () => {
  expect(nyYear(Date.parse("2027-01-01T03:00:00Z"))).toBe(2026);
  expect(nyYear(Date.parse("2027-01-01T05:30:00Z"))).toBe(2027);
});
