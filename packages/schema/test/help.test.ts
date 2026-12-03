import { expect, test } from "bun:test";
import {
  addDays,
  HELP_FLAG,
  helpState,
  LAST_WEEK,
  weekCovers,
  type HelpRow,
  type HelpSchedule,
  type HelpTime,
} from "../src/help";

const MF: HelpSchedule = {
  what: null,
  week: [[], [[510, 1020]], [[510, 1020]], [[510, 1020]], [[510, 1020]], [[510, 1020]], []],
  nth: null,
};
const row = (schedules: HelpSchedule[] | null, flags = 0): HelpRow => [
  -73.99,
  40.75,
  3,
  0,
  "SNAP center",
  null,
  null,
  null,
  schedules,
  null,
  null,
  flags,
  0,
];
// Monday, December 1, 2026, at 10 AM.
const mon10: HelpTime = { dow: 1, min: 600, month: 12, date: 1, dim: 31 };

test("week-of-month rules: nth weekday and the last one", () => {
  expect(weekCovers(0, 20, 31)).toBe(true);
  expect(weekCovers(0b101, 6, 31)).toBe(true); // 1st
  expect(weekCovers(0b101, 13, 31)).toBe(false); // 2nd
  expect(weekCovers(0b101, 20, 31)).toBe(true); // 3rd
  expect(weekCovers(LAST_WEEK, 27, 31)).toBe(true);
  expect(weekCovers(LAST_WEEK, 20, 31)).toBe(false);
  expect(weekCovers(0b01111, 29, 31)).toBe(false); // "not on the 5th"
});

test("addDays carries the weekday, date and month over", () => {
  expect(addDays(mon10, 5)).toEqual({ dow: 6, min: 600, month: 12, date: 6, dim: 31 });
  expect(addDays({ ...mon10, date: 30 }, 3)).toEqual({ dow: 4, min: 600, month: 1, date: 2, dim: 31 });
});

test("open now, until close; closed with the next opening", () => {
  expect(helpState(row([MF]), mon10)).toEqual({ s: "open", until: 1020, what: null });
  expect(helpState(row([MF]), { ...mon10, min: 1100 })).toEqual({
    s: "closed",
    opens: { days: 1, dow: 2, min: 510, what: null },
  });
  // Friday evening: next is Monday.
  expect(helpState(row([MF]), { dow: 5, min: 1100, month: 12, date: 5, dim: 31 })).toEqual({
    s: "closed",
    opens: { days: 3, dow: 1, min: 510, what: null },
  });
});

test("a 1st and 3rd Saturday pantry skips the 2nd Saturday", () => {
  const sat: HelpSchedule = {
    what: "Pantry",
    week: [[], [], [], [], [], [], [[600, 720]]],
    nth: [0, 0, 0, 0, 0, 0, 0b101],
  };
  // Monday Dec 7, 2026: the next Saturday (Dec 12) is the 2nd, so it opens Dec 19.
  expect(helpState(row([sat]), { dow: 1, min: 600, month: 12, date: 7, dim: 31 })).toEqual({
    s: "closed",
    opens: { days: 12, dow: 6, min: 600, what: "Pantry" },
  });
});

test("two schedules: the open one wins, else the soonest", () => {
  const kitchen: HelpSchedule = { what: "Kitchen", week: [[], [[690, 780]], [], [], [], [], []], nth: null };
  const pantry: HelpSchedule = { what: "Pantry", week: [[], [[540, 600]], [], [], [], [], []], nth: null };
  expect(helpState(row([pantry, kitchen]), { ...mon10, min: 700 })).toEqual({ s: "open", until: 780, what: "Kitchen" });
  expect(helpState(row([pantry, kitchen]), { ...mon10, min: 500 })).toEqual({
    s: "closed",
    opens: { days: 0, dow: 1, min: 540, what: "Pantry" },
  });
});

test("around the clock, winter only around the clock, and unknown hours", () => {
  expect(helpState(row(null, HELP_FLAG.always), mon10)).toEqual({ s: "always" });
  const day: HelpSchedule = {
    what: null,
    week: Array.from({ length: 7 }, () => [[450, 1230]] as [number, number][]),
    nth: null,
  };
  expect(helpState(row([day], HELP_FLAG.winter24), { ...mon10, min: 60 })).toEqual({ s: "always" });
  expect(helpState(row([day], HELP_FLAG.winter24), { dow: 1, min: 60, month: 7, date: 6, dim: 31 }).s).toBe("closed");
  expect(helpState(row(null), mon10)).toEqual({ s: "unknown" });
});
