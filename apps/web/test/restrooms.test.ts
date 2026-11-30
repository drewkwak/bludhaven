import { expect, test } from "bun:test";
import { restroomQuestion, restroomMapHref } from "../src/lib/restroomAsk";
import { stateText, todayText } from "../src/lib/restrooms";
import type { RestroomRow } from "@bludhaven/schema/restrooms";

test("restroom questions, and home questions that only mention a bathroom", () => {
  for (const q of ["public restrooms", "bathroom near Union Square", "where can I pee", "toilets in Bryant Park"])
    expect(restroomQuestion(q)).toBe(true);
  for (const q of [
    "how many bathrooms does 350 5th Ave have",
    "2 bath apartment in Stuy Town",
    "mold in my bathroom",
    "rent near Union Square",
  ])
    expect(restroomQuestion(q)).toBe(false);
});

test("the layer's link keeps the view", () => {
  expect(restroomMapHref()).toBe("/?explore=1&layers=boro,restrooms");
  expect(restroomMapHref({ lon: -73.9857, lat: 40.7484 })).toBe(
    "/?explore=1&layers=boro,restrooms&z=16.00/40.7484/-73.9857",
  );
});

test("states and today's hours in words", () => {
  const at = { dow: 1, min: 600, month: 11 };
  expect(stateText({ s: "open", until: 1320, dusk: false }, at)).toBe("Open now · until 10 PM");
  expect(stateText({ s: "closed", opens: { dow: 2, min: 480 } }, at)).toBe("Closed now · opens Tue 8 AM");
  expect(stateText({ s: "closed", opens: { dow: 1, min: 780 } }, at)).toBe("Closed now · opens 1 PM");
  expect(stateText({ s: "unknown", why: "hours" }, at)).toBe("Hours unclear");
  const week = Array.from({ length: 7 }, () => [[480, 960]] as [number, number][]);
  week[0] = [];
  const r: RestroomRow = [-73.98, 40.75, "Test", 0, null, 0, 0, week, null, 0, 0, 0, null];
  expect(todayText(r, at)).toBe("8 AM–4 PM");
  expect(todayText(r, { ...at, dow: 0 })).toBe("Closed today");
});
