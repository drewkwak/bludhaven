import { expect, test } from "bun:test";
import {
  blockers,
  clear,
  floorsShown,
  floorsText,
  hoursText,
  clock,
  nyInstant,
  nyOffset,
  sideOf,
  stepAt,
  sunAt,
  sunDay,
  wallCells,
} from "../src/features/dossier/stage/hologram/sun";
import { sunDays, nyToday, nyMinuteNow, sunHoursShort, winterSunLine } from "../src/features/dossier/stage/hologram/days";
import type { Prism, Scene, XY } from "../src/features/dossier/stage/hologram/scene";

const LAT = 40.7,
  LON = -74;
const deg = (r: number) => (r * 180) / Math.PI;
const box = (x: number, y: number, w: number, d: number): XY[] => [
  [x, y],
  [x + w, y],
  [x + w, y + d],
  [x, y + d],
];
const prism = (ring: XY[], h: number, target = false): Prism => ({
  rings: [ring],
  z0: 0,
  z1: h,
  target,
  d: Math.hypot(ring[0]![0], ring[0]![1]),
});
const scene = (prisms: Prism[], floors: number): Scene => {
  const top = Math.max(...prisms.filter((p) => p.target).map((p) => p.z1));
  return { prisms, top, floors, floorM: top / floors, view: 60, lit: [], origin: { x: 0, y: 0, ground: 0 } };
};

test("the sun over New York is where almanacs put it", () => {
  // Solar noon on the June solstice: about 72.8° up, due south.
  const jun = sunAt(nyInstant("2026-06-21", 12 * 60 + 57), LAT, LON);
  expect(deg(jun.alt)).toBeGreaterThan(72);
  expect(deg(jun.alt)).toBeLessThan(73.5);
  expect(Math.abs(deg(jun.az) - 180)).toBeLessThan(3);
  // December solstice noon: about 25.9° up.
  const dec = sunAt(nyInstant("2026-12-21", 11 * 60 + 55), LAT, LON);
  expect(deg(dec.alt)).toBeGreaterThan(25);
  expect(deg(dec.alt)).toBeLessThan(26.5);
  // Morning sun is in the east, evening in the west; midnight is below the horizon.
  expect(deg(sunAt(nyInstant("2026-03-20", 8 * 60), LAT, LON).az)).toBeLessThan(130);
  expect(deg(sunAt(nyInstant("2026-03-20", 17 * 60), LAT, LON).az)).toBeGreaterThan(230);
  expect(sunAt(nyInstant("2026-03-20", 0), LAT, LON).alt).toBeLessThan(0);
});

test("New York clock time follows daylight saving", () => {
  expect(nyOffset("2026-01-15")).toBe(-300);
  expect(nyOffset("2026-07-15")).toBe(-240);
  expect(new Date(nyInstant("2026-07-15", 9 * 60)).toISOString()).toBe("2026-07-15T13:00:00.000Z");
  expect(nyToday(new Date("2026-11-30T03:00:00Z"))).toBe("2026-11-29");
  expect(nyMinuteNow(new Date("2026-11-29T19:05:00Z"))).toBe(14 * 60 + 5);
  expect(sunDays(new Date("2026-11-29T19:05:00Z")).map((d) => d.day)).toEqual([
    "2026-11-29",
    "2026-12-21",
    "2026-03-20",
    "2026-06-21",
  ]);
});

test("a ray is blocked by a taller building in the way and clears a lower one", () => {
  const south = { alt: Math.PI / 6, az: Math.PI }; // 30° up, due south
  // A 30 m building 10 m to the south: at 10 m out the ray has risen only 5.8 m.
  const B = blockers([prism(box(-10, -30, 20, 20), 30)]);
  expect(clear(0, 0, 2, south, B)).toBe(false);
  // From 25 m up the ray passes over its roof.
  expect(clear(0, 0, 25, south, B)).toBe(true);
  // Toward the north there is nothing.
  expect(clear(0, 0, 2, { alt: Math.PI / 6, az: 0 }, B)).toBe(true);
  // Below the horizon is never sun.
  expect(clear(0, 0, 50, { alt: -0.1, az: Math.PI }, B)).toBe(false);
});

test("walls are cut by floor; a wall against a taller neighbor is shared and never lit", () => {
  const me = prism(box(-5, -5, 10, 10), 12, true);
  const west = prism(box(-15, -5, 10, 10), 20);
  const s = scene([me, west], 4);
  const B = blockers(s.prisms);
  const cells = wallCells(s, B);
  expect(new Set(cells.map((c) => c.floor))).toEqual(new Set([1, 2, 3, 4]));
  expect(new Set(cells.map((c) => c.side))).toEqual(new Set(["north", "east", "south", "west"]));
  expect(cells.filter((c) => c.side === "west").every((c) => c.shared)).toBe(true);
  expect(cells.filter((c) => c.side === "south").some((c) => c.shared)).toBe(false);
  const d = sunDay("2026-12-21", LAT, LON, cells, 4, B);
  expect(d.minutes.length).toBeGreaterThan(50);
  expect(d.sunrise).toBeGreaterThanOrEqual(7 * 60);
  expect(d.sunset).toBeLessThanOrEqual(17 * 60);
  const side = (n: string) => d.sides.find((x) => x.side === n)!.hours;
  expect(side("west").every((h) => h == null)).toBe(true);
  // In December a north wall gets no direct sun, and an open south wall gets most of the day.
  expect(side("north").every((h) => h === 0)).toBe(true);
  expect(side("south")[3]!).toBeGreaterThan(8);
  expect(d.floors.every((f) => f.some(Boolean))).toBe(true);
});

test("a tower to the south shades the low floors in winter, not the top", () => {
  const me = prism(box(-5, -5, 10, 10), 30, true);
  const tower = prism(box(-20, -60, 40, 20), 40);
  const s = scene([me, tower], 10);
  const B = blockers(s.prisms);
  const d = sunDay("2026-12-21", LAT, LON, wallCells(s, B), 10, B);
  const south = d.sides.find((x) => x.side === "south")!.hours;
  expect(south[0]!).toBeLessThan(south[9]!);
  expect(stepAt(d, d.minutes[3]! + 2)).toBe(3);
  expect(stepAt(d, 1)).toBe(-1);
});

test("sunrise and sunset are given to the minute, as almanacs give them", () => {
  const none = blockers([]);
  const dec = sunDay("2026-12-21", 40.6858, -73.9455, [], 1, none);
  expect(Math.abs(dec.sunrise - (7 * 60 + 16))).toBeLessThanOrEqual(2);
  expect(Math.abs(dec.sunset - (16 * 60 + 32))).toBeLessThanOrEqual(2);
  const jun = sunDay("2026-06-21", 40.6858, -73.9455, [], 1, none);
  expect(Math.abs(jun.sunrise - (5 * 60 + 25))).toBeLessThanOrEqual(2);
  expect(Math.abs(jun.sunset - (20 * 60 + 31))).toBeLessThanOrEqual(2);
});

test("words for the view", () => {
  expect(clock(14 * 60 + 5)).toBe("2:05 PM");
  expect(clock(0)).toBe("12:00 AM");
  expect(hoursText(0)).toBe("none");
  expect(hoursText(2 / 3)).toBe("40 min");
  expect(hoursText(3.4)).toBe("3.5 h");
  expect(floorsText([1, 2, 3, 5, 7, 8])).toBe("floors 1 to 3, 5 and 7, 8");
  expect(floorsText([4])).toBe("floor 4");
  expect(floorsShown(3)).toEqual([3, 2, 1]);
  expect(floorsShown(57)).toEqual([57, 43, 29, 14, 5, 1]);
  // The floor a planned building costs the most gets its own lane, so the card's figure can be checked (QA-161).
  expect(floorsShown(102, 9)).toEqual([102, 77, 51, 26, 9, 5, 1]);
  expect(floorsShown(102, 5)).toEqual([102, 77, 51, 26, 5, 1]);
  expect(sideOf(0, -1)).toBe("south");
  expect(sideOf(1, 1)).toBe("north-east");
});

test("daylight is said to the quarter hour, as the sun view's clock shows it (QA r67b)", async () => {
  const { daylightHours } = await import("../src/features/dossier/stage/hologram/days");
  expect(daylightHours(9 + 15 / 60)).toBe("9¼");
  expect(daylightHours(9.27)).toBe("9¼");
  expect(daylightHours(15.1)).toBe("15");
  expect(daylightHours(15.5)).toBe("15½");
  expect(daylightHours(0.2)).toBe("¼");
});

test("the winter sun line is short: hours by floor, and when in the day when it's known", () => {
  expect(winterSunLine({ hours: [7.5, 8, 9], up: 9.25 })).toBe("~9 h top floor · ~7½ h ground");
  expect(winterSunLine({ hours: [5, 6], pm: [4, 4.5], up: 9.25 })).toBe("~6 h top floor, mostly afternoon · ~5 h ground");
  expect(winterSunLine({ hours: [2], pm: [0.4], up: 9.25 })).toBe("~2 h, mostly morning");
  expect(winterSunLine({ hours: [8, 8.2], pm: [4, 4.1], up: 9.25 })).toBe("~8 h every floor, all day");
  expect(winterSunLine({ hours: [0.1, 0.2], up: 9.25 })).toBe("almost none");
  // QA-268: "all day" only near sunrise to sunset; a balanced 7 h of 9¼ says nothing about when.
  expect(winterSunLine({ hours: [6, 7], pm: [3, 3.5], up: 9.25 })).toBe("~7 h top floor · ~6 h ground");
  expect(winterSunLine({ hours: [9], pm: [4.5], up: 9.25 })).toBe("~9 h, all day");
  // Every floor only when the floors round the same: 9 and 8½ show both.
  expect(winterSunLine({ hours: [8.5, 9, 9], up: 9.25 })).toBe("~9 h top floor · ~8½ h ground");
  expect(sunHoursShort(0.6)).toBe("~½ h");
  expect(sunHoursShort(0.2)).toBe("<½ h");
});
