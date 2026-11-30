import { describe, expect, test } from "bun:test";
import { addDays, aspVerdict, clock, dayWord, nyTime, rulesText, span, windowsOn } from "../src/lib/asp";
import type { AspRule } from "@bludhaven/schema/asp";

const MON = 1 << 1;
const THU = 1 << 4;
// Mon & Thu 8:30–10 AM.
const rules: AspRule[] = [[MON | THU, 510, 600]];

describe("New York time", () => {
  test("reads the wall clock in New York whatever the instant's zone", () => {
    // 2026-11-30 13:45 UTC is 8:45 AM EST, a Monday.
    expect(nyTime(new Date("2026-11-30T13:45:00Z"))).toEqual({ day: "2026-11-30", dow: 1, min: 525 });
    // Summer time: 12:00 UTC is 8 AM EDT.
    expect(nyTime(new Date("2026-07-06T12:00:00Z")).min).toBe(480);
  });
  test("adds days across months", () => expect(addDays("2026-11-30", 2)).toBe("2026-12-02"));
});

describe("verdict", () => {
  test("move during a window", () => {
    const v = aspVerdict(rules, { day: "2026-11-30", dow: 1, min: 525 });
    expect(v.kind).toBe("move");
    if (v.kind === "move") {
      expect(v.until.end).toBe(600);
      expect(v.next?.day).toBe("2026-12-03");
    }
  });
  test("ok until the next window, after today's has ended", () => {
    const v = aspVerdict(rules, { day: "2026-11-30", dow: 1, min: 600 });
    expect(v).toEqual({ kind: "ok", next: { day: "2026-12-03", dow: 4, start: 510, end: 600 } });
  });
  test("a holiday is skipped: Thanksgiving Thursday 2026", () => {
    const v = aspVerdict(rules, { day: "2026-11-24", dow: 2, min: 600 });
    expect(v.kind === "ok" && v.next?.day).toBe("2026-11-30");
    expect(windowsOn(rules, "2026-11-26")[0]?.off).toBe("Thanksgiving");
  });
  test("an emergency suspension passed in is skipped too", () => {
    const v = aspVerdict(rules, { day: "2026-11-30", dow: 1, min: 525 }, { "2026-11-30": "Snow" });
    expect(v.kind === "ok" && v.next?.day).toBe("2026-12-03");
  });
  test("no rules: ok with nothing next", () =>
    expect(aspVerdict([], { day: "2026-11-30", dow: 1, min: 0 })).toEqual({ kind: "ok" }));
  test("overlapping rules merge", () => {
    expect(
      windowsOn(
        [
          [MON, 480, 540],
          [MON, 510, 600],
        ],
        "2026-11-30",
      ).map((w) => [w.start, w.end]),
    ).toEqual([[480, 600]]);
  });
});

describe("words", () => {
  test("clock", () => {
    expect([clock(510), clock(720), clock(0), clock(780)]).toEqual(["8:30 AM", "noon", "midnight", "1 PM"]);
  });
  test("span", () => {
    expect(span(510, 600)).toBe("8:30–10 AM");
    expect(span(690, 780)).toBe("11:30 AM–1 PM");
  });
  test("rules", () => expect(rulesText(rules)).toBe("Mon & Thu 8:30–10 AM"));
  test("day words", () => {
    expect(dayWord("2026-11-30", "2026-11-30")).toBe("today");
    expect(dayWord("2026-12-01", "2026-11-30")).toBe("tomorrow");
    expect(dayWord("2026-12-03", "2026-11-30")).toBe("Thursday");
    expect(dayWord("2026-12-10", "2026-11-30")).toBe("Thu Dec 10");
  });
});

describe("days", () => {
  test("runs", async () => {
    const { daysText } = await import("../src/lib/asp");
    expect(daysText(0b1111110)).toBe("Mon–Sat");
    expect(daysText(0b0101010)).toBe("Mon, Wed & Fri");
    expect(daysText(0b0010010)).toBe("Mon & Thu");
    expect(daysText(0b0111110)).toBe("Mon–Fri");
  });
});

test("street names", async () => {
  const { streetName } = await import("../src/lib/asp");
  expect(streetName("WEST 186 STREET")).toBe("W 186th St");
  expect(streetName("5 AVENUE")).toBe("5th Ave");
  expect(streetName("SAINT NICHOLAS AVENUE")).toBe("Saint Nicholas Ave");
  expect(streetName("BROADWAY")).toBe("Broadway");
  expect(streetName("EAST DRIVE")).toBe("East Dr");
});

test("parking questions", async () => {
  const { parkingQuestion } = await import("../src/lib/askLocal");
  for (const q of [
    "is my car ok on 1st ave",
    "alternate side parking tomorrow",
    "street cleaning 350 5th ave",
    "when do I move my car",
    "ASP suspended today?",
    "can I leave my car parked on the street near Stuyvesant Town tomorrow morning",
    "will my car get towed",
  ])
    expect(parkingQuestion(q)).toBe(true);
  for (const q of ["parking garages near me", "rent in astoria", "aspirin", "car crashes in Astoria", "is the car wash on my street open"]) expect(parkingQuestion(q)).toBe(false);
});
