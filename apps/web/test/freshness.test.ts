import { describe, expect, test } from "bun:test";
import { freshText } from "../src/lib/freshness";
import { dataAsOf, refreshDay, sourceAt } from "../src/lib/freshness";

const NOW = Date.parse("2026-11-30T18:00:00Z");

test("the catalog says when the city last updated a dataset, not only when we refreshed it", () => {
  expect(freshText("2026-11-30T12:00:00Z", "2026-11-22T15:00:00Z", NOW).text).toBe(
    "city's last update Nov 22 · refreshed Nov 30",
  );
  expect(freshText("2026-11-30T12:00:00Z", "2026-07-15T00:00:00Z", NOW).text).toBe(
    "city's last update Jul 2026 · refreshed Nov 30",
  );
  const old = freshText("2026-11-29T12:00:00Z", "2019-04-30T12:00:00Z", NOW);
  expect(old).toEqual({ text: "not updated by the city since Apr 2019 · refreshed Nov 29", old: true });
  expect(freshText("2026-11-30T12:00:00Z", undefined, NOW).text).toBe("refreshed Nov 30");
});

test("the source date is the newest parseable one", () => {
  expect(sourceAt({ a: "2026-10-30", b: "2026-11-10T17:38:00.000Z", c: "" })).toEqual({
    source_at: "2026-11-10T17:38:00.000Z",
  });
  expect(sourceAt({})).toEqual({});
});

test("an unparseable source date falls back to our refresh date", () => {
  expect(freshText("2026-11-30T12:00:00Z", "not a date", NOW).text).toBe("refreshed Nov 30");
});

test("the oldest of the daily sets, so the date is true of each", () => {
  const at = dataAsOf({
    "311": { refreshed_at: "2026-12-20T12:00:00Z" },
    evictions: { refreshed_at: "2026-11-28T12:00:00Z" },
    restaurants: { refreshed_at: "2026-12-21T12:00:00Z" },
  });
  expect(at).toBe("2026-11-28T12:00:00.000Z");
});

describe("when the app's data last changed", () => {
  test("the newest publish of any dataset, not rent's alone", () => {
    const at = dataAsOf({
      rent: { refreshed_at: "2026-11-29T10:00:00Z" },
      points: { refreshed_at: "2026-12-02T13:00:48Z" },
      owners: { refreshed_at: "2026-12-02T11:37:00Z" },
    });
    expect(at).toBe("2026-12-02T13:00:48.000Z");
    expect(refreshDay(at!)).toBe("Dec 2");
  });
  test("no dates, no claim", () => {
    expect(dataAsOf({})).toBeUndefined();
    expect(dataAsOf({ x: { refreshed_at: "soon" } })).toBeUndefined();
  });
});
