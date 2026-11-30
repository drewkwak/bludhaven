import { expect, test } from "bun:test";
import { freshText } from "../src/lib/freshness";
import { sourceAt } from "../src/lib/freshness";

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
