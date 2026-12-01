import { expect, test } from "bun:test";
import { stationAfterAt } from "../src/lib/stationTyped";

test("a station named after at or from in a question about trains", () => {
  expect(stationAfterAt("when is the next L train at Bedford Av")).toBe("Bedford Av");
  expect(stationAfterAt("next train from Times Sq station?")).toBe("Times Sq");
  expect(stationAfterAt("when do trains arrive at the 103 St station")).toBe("103 St");
});

test("no station without a question about trains", () => {
  expect(stationAfterAt("rats at 1 Stuyvesant Oval")).toBeUndefined();
  expect(stationAfterAt("rent in Astoria")).toBeUndefined();
});
