import { expect, test } from "bun:test";
import { decide, syncIssue } from "./issue";

test("a regression is red once, then tracked in its issue until it is fixed", () => {
  expect(decide("over", false)).toEqual({ action: "open", fail: true });
  expect(decide("over", true)).toEqual({ action: "update", fail: false });
  expect(decide("ok", true)).toEqual({ action: "close", fail: false });
  expect(decide("ok", false)).toEqual({ action: "none", fail: false });
});

test("without a token (a local run) over budget simply fails, and nothing is fetched", async () => {
  expect(await syncIssue("over", "", {})).toBe(true);
  expect(await syncIssue("ok", "", {})).toBe(false);
});
