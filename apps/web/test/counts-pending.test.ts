import { expect, test } from "bun:test";
import { countsPending } from "../src/lib/answerMap";

test("the map waits for a dataset's counts, and not for counts it doesn't have", () => {
  expect(countsPending({ loading: true, arrived: false, painted: false })).toBe(true);
  // The answer is ready first: its paint holds back, so the map doesn't change color twice.
  expect(countsPending({ loading: true, arrived: false, painted: true })).toBe(true);
  expect(countsPending({ loading: false, arrived: true, painted: false })).toBe(false);
  // Air quality: nothing to load, so the answer's own values color the map.
  expect(countsPending({ loading: false, arrived: false, painted: true })).toBe(false);
  // No counts and no paint: plain areas, never rent.
  expect(countsPending({ loading: false, arrived: false, painted: false })).toBe(true);
});
