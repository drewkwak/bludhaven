import { expect, test } from "bun:test";
import {
  DUSK,
  nearestRestrooms,
  openState,
  parseHours,
  parseRange,
  type RestroomRow,
  type Week,
} from "../src/restrooms";

const daily = (o: number, c: number): Week => Array.from({ length: 7 }, () => [[o, c]]);

test("ranges read with or without minutes, half-day words and dusk", () => {
  expect(parseRange("7am-10pm")).toEqual([420, 1320]);
  expect(parseRange("9:00am-5:00pm")).toEqual([540, 1020]);
  expect(parseRange("10:00 am - 6:00 pm")).toEqual([600, 1080]);
  expect(parseRange("8-4pm")).toEqual([480, 960]);
  expect(parseRange("7am - dusk")).toEqual([420, DUSK]);
  expect(parseRange("12:00pm-10:00pm")).toEqual([720, 1320]);
  // A typo on the list: a pm opening after the close is the morning.
  expect(parseRange("10:00 pm - 7:00 pm")).toEqual([600, 1140]);
  expect(parseRange("6 am - 1 am")).toEqual([360, 1440]);
  expect(parseRange("0")).toBeNull();
});

test("the parks' standard hours, with later hours in season set aside", () => {
  expect(parseHours("8am-4pm, Open later seasonally")).toEqual({ week: daily(480, 960), later: true });
});

test("a library's day-by-day table, with a closed day", () => {
  const h = parseHours(
    "Sunday: Closed \nMonday: 10:00 am - 6:00 pm \nTuesday: 1:00 pm - 6:00 pm \nWednesday: 10:00 am - 6:00 pm \nThursday: 12:00 pm - 8:00 pm \nFriday: 10:00 am - 6:00 pm \nSaturday: 10:00 am - 5:00 pm",
  );
  expect(h?.week[0]).toEqual([]);
  expect(h?.week[2]).toEqual([[780, 1080]]);
  expect(h?.week[4]).toEqual([[720, 1200]]);
  const tabs = parseHours(
    "Monday\t10 am - 6 pm\nTuesday\t1 pm - 8 pm\nWednesday\t10 am - 6 pm\nThursday\t10 am - 8 pm\nFriday\t10 am - 6 pm\nSaturday\t10 am - 5 pm\nSunday\tCLOSED",
  );
  expect(tabs?.week[1]).toEqual([[600, 1080]]);
  expect(tabs?.week[0]).toEqual([]);
});

test("days written out in a sentence carry to the hours after them", () => {
  const h = parseHours(
    "Monday to Friday, 9:00 am to 8:00 pm, Saturday, 10:00 am to 8:00 pm, and Sunday, 11:00 am to 7:00 pm",
  );
  expect(h?.week[3]).toEqual([[540, 1200]]);
  expect(h?.week[6]).toEqual([[600, 1200]]);
  expect(h?.week[0]).toEqual([[660, 1140]]);
  expect(parseHours("TUES-SUN 12pm-10pm")?.week[1]).toEqual([]);
  expect(parseHours("Everyday 8:00 am-10:00 pm")?.week[5]).toEqual([[480, 1320]]);
  expect(parseHours("6:00am-8:00pm Daily")?.week[0]).toEqual([[360, 1200]]);
  expect(parseHours("24 Hours")?.week[2]).toEqual([[0, 1440]]);
  const list = parseHours("Sun, Mon, Weds: 9:30am - 10pm; Tues, Thurs-Sat: 9:30am - 8pm");
  expect(list?.week.map((d) => d[0]?.[1])).toEqual([1320, 1320, 1200, 1320, 1200, 1200, 1200]);
  expect(parseHours("Monday to Saturday: 7:00 am-11:00 pm; Sunday & holidays: 11:00 am-7:00 pm")?.week[0]).toEqual([
    [660, 1140],
  ]);
  expect(parseHours("Monday to Saturday:  8:30 am-10:00 pm; Sundays: 10:00 am-7:00 pm.")?.week[0]).toEqual([
    [600, 1140],
  ]);
  expect(parseHours("Open all days, 5am-10pm ET")?.week[4]).toEqual([[300, 1320]]);
  expect(
    parseHours("Mon-Tues: 8am - 12am; Wed-Thurs: 10am - 12am; Fri: 8am - 10pm; Sat-Sun: 8am - 10:30pm")?.week[3],
  ).toEqual([[600, 1440]]);
  expect(parseHours("Open 24/7")?.week[2]).toEqual([[0, 1440]]);
});

test("text a week can't hold stays unread", () => {
  for (const t of [
    "March-October: 7am - 11pm, November-March: 7am - 10pm",
    "Fall, spring summer: 7am - 9pm. Winter: 7am - 5:30pm",
    "Bathrooms are open from 7 a.m.-7 p.m., with a one-hour closure for cleaning from 12 noon-1 p.m.",
    "Open by permit",
    "Temp Closed",
    "0",
    "Open during Urban Park Ranger programming",
    "10 am to 5 pm on weedays",
    "Everyday 11:30 am-7:30 pm, except Mondays, Thanksgiving, Christmas, and New Year's",
    "6am - 12am, 8am - 10pm",
    "7:30am - 8:30pm/dusk",
    "",
  ])
    expect(parseHours(t)).toBeNull();
});

const row = (week: Week | null, extra: Partial<{ closed: 0 | 1; seasonal: 0 | 1; later: 0 | 1 }> = {}): RestroomRow => [
  -73.98,
  40.75,
  "Test Park",
  0,
  "NYC Parks",
  extra.closed ?? 0,
  0,
  week,
  null,
  extra.seasonal ?? 0,
  extra.later ?? 0,
  0,
  null,
];

test("open now, closed until the next opening, or honestly unknown", () => {
  const w = daily(480, 960);
  expect(openState(row(w), { dow: 2, min: 600, month: 11 })).toEqual({ s: "open", until: 960, dusk: false });
  expect(openState(row(w), { dow: 2, min: 1000, month: 11 })).toEqual({ s: "closed", opens: { dow: 3, min: 480 } });
  expect(openState(row(w), { dow: 2, min: 300, month: 11 })).toEqual({ s: "closed", opens: { dow: 2, min: 480 } });
  // Later hours in season: past the posted close in July it may be open.
  expect(openState(row(w, { later: 1 }), { dow: 2, min: 1000, month: 7 })).toEqual({ s: "unknown", why: "later" });
  expect(openState(row(w, { seasonal: 1 }), { dow: 2, min: 600, month: 12 })).toEqual({ s: "unknown", why: "season" });
  expect(openState(row(null), { dow: 2, min: 600, month: 6 })).toEqual({ s: "unknown", why: "hours" });
  expect(openState(row(w, { closed: 1 }), { dow: 2, min: 600, month: 6 })).toEqual({ s: "unknown", why: "listed" });
  // Dusk is that month's sunset.
  expect(openState(row(daily(420, DUSK)), { dow: 1, min: 1000, month: 12 })).toEqual({
    s: "closed",
    opens: { dow: 2, min: 420 },
  });
  expect(openState(row(daily(420, DUSK)), { dow: 1, min: 1000, month: 6 })).toMatchObject({ s: "open", dusk: true });
});

test("the nearest restroom skips ones listed closed", () => {
  const a = row(null, { closed: 1 });
  const b: RestroomRow = [...row(null)];
  b[0] = -73.97;
  const near = nearestRestrooms([a, b], [-73.98, 40.75]);
  expect(near.map((x) => x.i)).toEqual([1]);
  expect(Math.round(near[0]!.m)).toBe(844);
});
