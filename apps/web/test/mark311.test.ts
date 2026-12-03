import { expect, test } from "bun:test";
import { serviceSpans } from "../src/lib/mark311";

const marked = (x: string) => serviceSpans(x).length;

test("311 as the service is marked", () => {
  expect(marked("1,593 311 requests")).toBe(1);
  expect(marked("311 complaints in 10001")).toBe(1);
  expect(marked("Calls to 311")).toBe(1);
  expect(marked("1,593 requests to 311.")).toBe(1);
  expect(marked("311")).toBe(1);
  expect(marked("All 311 requests, by ZIP code")).toBe(1);
  expect(marked("311's data")).toBe(1);
  expect(marked("311 noise complaints")).toBe(1);
  expect(marked("311 heat and hot-water complaints")).toBe(1);
});

test("311 as an address or inside a figure stays plain", () => {
  expect(marked("311 Broadway")).toBe(0);
  expect(marked("311 W 42nd St")).toBe(0);
  expect(marked("in 311 W 42nd St")).toBe(0);
  expect(marked("2,311 requests")).toBe(0);
  expect(marked("$311 a month")).toBe(0);
  expect(marked("3.11 or 311.5")).toBe(0);
  expect(marked("10311")).toBe(0);
  expect(marked("ZIP 10311 requests")).toBe(0);
});

test("Spanish names the service before the number", () => {
  expect(marked("12 solicitudes al 311 por código postal")).toBe(1);
  expect(marked("Todo el 311")).toBe(1);
  expect(marked("al 311 Broadway")).toBe(0);
});
