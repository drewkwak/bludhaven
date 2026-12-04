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
  const { parkingQuestion } = await import("../src/lib/parkAsk");
  for (const q of [
    "is my car ok on 1st ave",
    "can I leave my car parked on the street near Stuyvesant Town tomorrow morning",
    "alternate side parking",
    "where can I park tonight",
    "alternate side parking tomorrow",
    "street cleaning 350 5th ave",
    "when do I move my car",
    "ASP suspended today?",
    "will my car get towed",
  ])
    expect(parkingQuestion(q)).toBe(true);
  for (const q of ["parking garages near me", "rent in astoria", "aspirin", "car crashes in Astoria", "is the car wash on my street open", "garage and parking lot licenses"])
    expect(parkingQuestion(q)).toBe(false);
});

test("the place a parking question names", async () => {
  const { parkPlace } = await import("../src/lib/parkPlace");
  expect(parkPlace("is my car ok on 1st ave")).toBe("1st ave");
  expect(parkPlace("is my car ok at 1st Ave & E 17th St?")).toBe("1st Ave & E 17th St");
  expect(parkPlace("can I leave my car parked on the street near Stuyvesant Town tomorrow morning")).toBe("Stuyvesant Town");
  expect(parkPlace("street cleaning near 350 5th Ave on Thursday")).toBe("350 5th Ave");
  expect(parkPlace("is my car ok here")).toBeUndefined();
  expect(parkPlace("alternate side parking")).toBeUndefined();
  expect(parkPlace("did I park on the right side")).toBeUndefined();
});

test("corners as typed", async () => {
  const { cornerOf, cornerKeys } = await import("../src/lib/parkPlace");
  const { cornerKey, streetKey } = await import("@bludhaven/schema/asp");
  expect(cornerOf("1st Ave & E 17th St")).toEqual(["1st Ave", "E 17th St"]);
  expect(cornerOf("Bedford Ave and N 7th St, Brooklyn")).toEqual(["Bedford Ave", "N 7th St"]);
  expect(cornerOf("350 5th Ave")).toBeUndefined();
  expect(cornerOf("Stuyvesant Town")).toBeUndefined();
  expect(streetKey("1st Ave")).toBe("1 AVENUE");
  expect(streetKey("FIRST AVENUE")).toBe("1 AVENUE");
  expect(streetKey("E 17th St")).toBe("EAST 17 STREET");
  expect(streetKey("St Marks Ave")).toBe("SAINT MARKS AVENUE");
  expect(streetKey("Avenue N")).toBe("AVENUE N");
  expect(streetKey("B 70 St")).toBe("BEACH 70 STREET");
  expect(streetKey("Avenue of the Americas")).toBe("6 AVENUE");
  expect(cornerKey("E 17th St", "1st Ave")).toBe(cornerKey("FIRST AVENUE", "EAST 17 STREET"));
  // "1st ave and 17th": the bare number is tried as a street, east and west.
  expect(cornerKeys("1st ave", "17th")).toContain(cornerKey("1 AVENUE", "EAST 17 STREET"));
});

test("curbs on the map", async () => {
  const { curbFeatures, tilesInBox } = await import("../src/lib/curbs");
  const { nyTime } = await import("../src/lib/asp");
  // Monday Nov 30 2026, 9:00 AM in New York.
  const now = nyTime(new Date("2026-11-30T14:00:00Z"));
  const MON = 1 << 1;
  const TUE = 1 << 2;
  const FRI = 1 << 5;
  const fc = curbFeatures(
    [
      ["P-1", 1, "1 AVENUE", "EAST 16 STREET", "EAST 17 STREET", "E", [[MON, 510, 600]], [[-73.98, 40.73], [-73.981, 40.731]]],
      ["P-2", 1, "1 AVENUE", "EAST 16 STREET", "EAST 17 STREET", "W", [[TUE, 0, 90]], [[-73.982, 40.73]]],
      ["P-3", 1, "1 AVENUE", "EAST 17 STREET", "EAST 18 STREET", "W", [[FRI, 510, 600]], [[-73.982, 40.732], [-73.983, 40.733]]],
    ],
    now,
  );
  expect(fc.features.map((f) => f.properties.t)).toEqual([0, 1, 2]);
  // A one-sign stretch is still a short line, so it can be seen and tapped.
  expect(fc.features[1]!.geometry.type).toBe("LineString");
  // The two sides of one block go to their own sides of the street whatever DOT's positions say:
  // here the west side's sign sits east of the east side's.
  const { curbGeometry } = await import("../src/lib/curbs");
  const g = curbGeometry([
    ["P-1", 1, "1 AVENUE", "A", "B", "E", [], [[-73.9805, 40.7339], [-73.9802, 40.7344]]],
    ["P-2", 1, "1 AVENUE", "A", "B", "W", [], [[-73.9801, 40.7339], [-73.9798, 40.7344]]],
  ]);
  const rightIsEast = (x: { line: [number, number][]; o: 1 | -1 }) => {
    const [[, y0], [, y1]] = x.line;
    // The right of the direction, east and north positive, is (dy, -dx); its east part times o.
    return (y1! - y0!) * x.o > 0;
  };
  expect(rightIsEast(g[0]!)).toBe(true);
  expect(rightIsEast(g[1]!)).toBe(false);
  expect(tilesInBox(-73.99, 40.72, -73.97, 40.74).length).toBeGreaterThan(0);
  expect(tilesInBox(-74.1, 40.6, -73.8, 40.9)).toEqual([]);
});

test("curbs for a car left until later", async () => {
  const { curbStateUntil, horizons } = await import("../src/lib/curbs");
  const { aspVerdict, nyTime } = await import("../src/lib/asp");
  // Monday Nov 30 2026, 10:10 AM in New York.
  const now = nyTime(new Date("2026-11-30T15:10:00Z"));
  const hs = horizons(now);
  expect(hs.map((h) => h.label)).toEqual(["Now", "Tonight 8 PM", "Tomorrow 7 AM", "Tomorrow noon"]);
  expect(hs.map((h) => h.short)).toEqual(["Now", "8 PM", "Tue 7 AM", "Tue noon"]);
  // After 8 PM there's no "tonight"; before 7 AM the morning is this one.
  expect(horizons(nyTime(new Date("2026-12-01T02:00:00Z"))).map((h) => h.id)).toEqual(["now", "morning", "noon"]);
  expect(horizons(nyTime(new Date("2026-12-01T10:00:00Z")))[2]!.label).toBe("Today 7 AM");
  const TUE = 1 << 2;
  const MON = 1 << 1;
  const tue8 = aspVerdict([[TUE, 480, 510]], now);
  const [, tonight, morning, noon] = hs;
  // Tuesday 8 AM cleaning: fine tonight, soon after 7 AM, before noon.
  expect(curbStateUntil(tue8, now, tonight!.at)).toBe(2);
  expect(curbStateUntil(tue8, now, morning!.at)).toBe(1);
  expect(curbStateUntil(tue8, now, noon!.at)).toBe(0);
  // Cleaning on now is red whatever the time.
  expect(curbStateUntil(aspVerdict([[MON, 600, 690]], now), now, noon!.at)).toBe(0);
});

test("overlapping stretches of one side are one curb", async () => {
  const { mergeSides } = await import("../src/lib/curbs");
  const MON = 1 << 1;
  const THU = 1 << 4;
  const merged = mergeSides([
    ["P-1", 1, "1 AVENUE", "A", "B", "E", [[MON, 480, 510]], [[-73.98, 40.73], [-73.9806, 40.7310]]],
    ["P-2", 1, "1 AVENUE", "B", "A", "E", [[THU, 480, 510]], [[-73.9803, 40.7305], [-73.9809, 40.7315]]],
    // Further up the same side, not overlapping: its own curb.
    ["P-3", 1, "1 AVENUE", "A", "B", "E", [[THU, 690, 780]], [[-73.9815, 40.7325], [-73.982, 40.7333]]],
    // The other side is never joined.
    ["P-4", 1, "1 AVENUE", "A", "B", "W", [[MON, 480, 510]], [[-73.98, 40.73], [-73.9806, 40.7310]]],
  ]);
  expect(merged.length).toBe(3);
  const e = merged.find((x) => x[7].length === 4)!;
  expect(e[5]).toBe("E");
  expect([...e[6]].sort((p, q) => p[0] - q[0])).toEqual([[MON, 480, 510], [THU, 480, 510]]);
});

test("the reminder carries New York's time zone", async () => {
  const { remindIcs } = await import("../src/lib/curbs");
  const ics = remindIcs({ day: "2026-12-03", dow: 4, start: 690, end: 780 }, "1st Ave, west side", "https://example.test/?layers=asp", new Date(0));
  expect(ics).toContain("BEGIN:VTIMEZONE");
  expect(ics).toContain("DTSTART;TZID=America/New_York:20261203T113000");
  expect(ics).toContain("URL:https://example.test/?layers=asp");
});

test("curbs near a spot, longest stay first", async () => {
  const { curbsByStay } = await import("../src/lib/curbs");
  const { nyTime } = await import("../src/lib/asp");
  // Monday Nov 30 2026, 9:00 AM in New York.
  const now = nyTime(new Date("2026-11-30T14:00:00Z"));
  const MON = 1 << 1;
  const TUE = 1 << 2;
  const FRI = 1 << 5;
  const rows = curbsByStay(
    [
      ["P-1", 1, "1 AVENUE", "EAST 16 STREET", "EAST 17 STREET", "E", [[MON, 510, 600]], [[-73.98, 40.73]]],
      ["P-2", 1, "1 AVENUE", "EAST 16 STREET", "EAST 17 STREET", "W", [[TUE, 0, 90]], [[-73.9802, 40.73]]],
      ["P-3", 1, "EAST 17 STREET", "1 AVENUE", "2 AVENUE", "N", [[FRI, 510, 600]], [[-73.9805, 40.7302]]],
      ["P-4", 1, "EAST 17 STREET", "1 AVENUE", "2 AVENUE", "S", [], [[-73.9806, 40.7301]]],
      // Too far to list.
      ["P-5", 1, "EAST 30 STREET", "1 AVENUE", "2 AVENUE", "N", [], [[-73.97, 40.74]]],
    ],
    -73.98,
    40.73,
    now,
  );
  // No sign in two weeks, then Friday, then Tuesday, then cleaning now last.
  expect(rows.map((r) => r.side[0])).toEqual(["P-4", "P-3", "P-2", "P-1"]);
  expect(rows[3]!.stay).toBe(0);
});

test("days off from the calendar", async () => {
  const { daysOff } = await import("../src/lib/asp");
  const off = daysOff("2026-12-03", 29);
  expect(off.map((d) => d.day)).toEqual(["2026-12-08", "2026-12-25"]);
  expect(off[1]!.meters).toBe(true);
  expect(daysOff("2026-12-25", 1)[0]!.name).toBe("Christmas Day");
});
