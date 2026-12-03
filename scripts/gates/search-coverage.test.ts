import { expect, test } from "bun:test";
import { publishedIds } from "./search-coverage";

test("reads the datasets the pipeline publishes", () => {
  const ids = publishedIds();
  expect(ids.has("rent")).toBe(true);
  expect(ids.has("facilityplaces")).toBe(true);
});
