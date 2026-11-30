import { describe, expect, test } from "bun:test";
import {
  aboveGround,
  affectedRoutes,
  checkTotals,
  crowding,
  elevatorStats,
  hoursLost,
  lateService,
  lineDelays,
  routesOfLine,
  weekendOf,
  weekendWork,
  type Feed,
} from "../src/sets/subway";

// A three-station line running east along one street: A and B elevated, C underground.
const row = (h: string, v: (string | number)[]) =>
  Object.fromEntries(h.split(",").map((k, i) => [k, String(v[i] ?? "")]));
const stops = [
  ["A", "A", 40.75, -73.95, 1, ""],
  ["AN", "A", 40.75, -73.95, "", "A"],
  ["B", "B", 40.75, -73.94, 1, ""],
  ["BN", "B", 40.75, -73.94, "", "B"],
  ["C", "C", 40.75, -73.93, 1, ""],
  ["CN", "C", 40.75, -73.93, "", "C"],
].map((v) => row("stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station", v));
const shapes = Array.from({ length: 21 }, (_, i) =>
  row("shape_id,shape_pt_sequence,shape_pt_lat,shape_pt_lon", ["s1", i, 40.75, -73.95 + i * 0.001]),
);
const trips = [
  row("route_id,trip_id,service_id,trip_headsign,direction_id,shape_id", ["7", "t1", "Weekday", "", 0, "s1"]),
  row("route_id,trip_id,service_id,trip_headsign,direction_id,shape_id", ["7", "t2", "Weekday", "", 0, "s1"]),
  row("route_id,trip_id,service_id,trip_headsign,direction_id,shape_id", ["7", "t3", "Saturday", "", 0, "s1"]),
];
const st = (trip: string, t0: number) =>
  ["AN", "BN", "CN"].map((s, i) => {
    const t = t0 + i * 120;
    const hms = `${String(Math.floor(t / 3600)).padStart(2, "0")}:${String(Math.floor((t % 3600) / 60)).padStart(2, "0")}:00`;
    return row("trip_id,arrival_time,departure_time,stop_id,stop_sequence", [trip, hms, hms, s, i + 1]);
  });
const feed: Feed = {
  stops,
  shapes,
  trips,
  stopTimes: [...st("t1", 8 * 3600), ...st("t2", 2 * 3600), ...st("t3", 9 * 3600)],
  calendar: [
    row("service_id,monday,saturday", ["Weekday", 1, 0]),
    row("service_id,monday,saturday", ["Saturday", 0, 1]),
  ],
};
const structure = new Map([
  ["A", "Elevated"],
  ["B", "Elevated"],
  ["C", "Subway"],
]);

describe("subway set", () => {
  test("weekday trains count on track between two above-ground stations only", () => {
    const cells = aboveGround(feed, structure);
    expect(cells.length).toBeGreaterThan(20);
    // Between A (-73.95) and B (-73.94): both weekday trains, one of them at 2 am. Saturday's train isn't counted.
    const mid = cells.find(([x]) => Math.abs(x - -73.945) < 0.0003)!;
    expect(mid.slice(2)).toEqual([2, 1, "7"]);
    // Nothing past B toward the underground station C.
    expect(cells.some(([x]) => x > -73.938)).toBe(false);
  });

  test("late service counts weekday trains leaving 1 to 5 am", () => {
    const late = lateService(feed);
    expect(late.get("A")).toEqual({ trains: 1, routes: ["7"] });
    expect(late.get("C")).toEqual({ trains: 1, routes: ["7"] });
  });

  test("elevator availability is hours up over hours, escalators left out", () => {
    const rows = [
      {
        station_complex_mrn: "611",
        equipment_code: "EL1",
        equipment_type: "Elevator",
        unscheduled_outages: "2",
        _24_hour_hours_available: "700",
        _24_hour_total_hours: "720",
      },
      {
        station_complex_mrn: "611",
        equipment_code: "EL1",
        equipment_type: "Elevator",
        unscheduled_outages: "1",
        _24_hour_hours_available: "620",
        _24_hour_total_hours: "720",
      },
      {
        station_complex_mrn: "611",
        equipment_code: "EL2",
        equipment_type: "Elevator",
        unscheduled_outages: "0",
        _24_hour_hours_available: "720",
        _24_hour_total_hours: "720",
      },
      {
        station_complex_mrn: "611",
        equipment_code: "ES9",
        equipment_type: "Escalator",
        unscheduled_outages: "9",
        _24_hour_hours_available: "0",
        _24_hour_total_hours: "720",
      },
    ];
    expect(elevatorStats(rows).get("611")).toEqual({
      n: 2,
      avail: Math.round((2040 / 2160) * 1e4) / 1e4,
      outages: 3,
      worst: Math.round((1320 / 1440) * 1e4) / 1e4,
    });
  });

  test("rush-hour delays are weighted by riders, and the MTA's line names map to routes", () => {
    expect(routesOfLine("JZ")).toEqual(["J", "Z"]);
    expect(routesOfLine("S 42nd")).toEqual(["GS"]);
    expect(routesOfLine("S Fkln")).toEqual(["FS"]);
    expect(routesOfLine("S Rock")).toEqual(["H"]);
    expect(routesOfLine("Systemwide")).toEqual([]);
    const d = lineDelays([
      {
        line: "G",
        period: "peak",
        num_passengers: "100",
        additional_platform_time: "1",
        additional_train_time: "0.5",
        over_five_mins_perc: "0.1",
      },
      {
        line: "G",
        period: "peak",
        num_passengers: "300",
        additional_platform_time: "2",
        additional_train_time: "1",
        over_five_mins_perc: "0.2",
      },
      {
        line: "G",
        period: "offpeak",
        num_passengers: "999",
        additional_platform_time: "9",
        additional_train_time: "9",
      },
    ]).get("G")!;
    expect(d).toEqual({ apt: 1.75, att: 0.88, over5: 0.175 });
    expect(hoursLost({ apt: 1.5, att: 0.9, over5: 0 })).toBe(20);
  });

  test("crowding averages weekday hours over the window's weekdays", () => {
    const c = crowding(
      [
        { station_complex_id: "1", dow: "1", hh: "8", n: "400" },
        { station_complex_id: "1", dow: "3", hh: "8", n: "400" },
        { station_complex_id: "1", dow: "3", hh: "17", n: "200" },
        { station_complex_id: "1", dow: "0", hh: "12", n: "100" },
      ],
      10,
      4,
    ).get("1")!;
    expect(c.hours[8]).toBe(80);
    expect(c.hours[17]).toBe(20);
    expect(c.day).toBe(100);
    expect(c.weekend).toBe(25);
  });

  test("weekend work: one per event, only alerts naming the weekend, by the week's Saturday", () => {
    expect(affectedRoutes("D | N")).toEqual(["D", "N"]);
    expect(affectedRoutes("S 42 St Shuttle | Franklin Av Shuttle")).toEqual(["GS", "FS"]);
    expect(weekendOf("2026-08-05T10:00:00.000")).toBe("2026-08-08"); // a Wednesday
    expect(weekendOf("2026-08-09T10:00:00.000")).toBe("2026-08-08"); // the Sunday
    const w = weekendWork([
      {
        event_id: "1",
        date: "2026-08-05T10:00:00",
        status_label: "planned-work",
        affected: "G",
        header: "This weekend, Sat and Sun, G trains run in two sections",
      },
      {
        event_id: "1",
        date: "2026-08-07T10:00:00",
        status_label: "planned-work",
        affected: "G",
        header: "Sat and Sun, G trains run in two sections",
      },
      {
        event_id: "2",
        date: "2026-08-12T10:00:00",
        status_label: "planned-work",
        affected: "G | L",
        header: "Weekend: no L trains between Broadway Junction and 8 Av",
      },
      {
        event_id: "3",
        date: "2026-08-12T10:00:00",
        status_label: "planned-work",
        affected: "F",
        header: "Late nights, Mon to Thu, F trains run local",
      },
      {
        event_id: "4",
        date: "2026-08-12T10:00:00",
        status_label: "some-delays",
        affected: "F",
        header: "Delays this weekend",
      },
    ]);
    expect(Object.fromEntries(w.routes)).toEqual({ G: 2, L: 1 });
    expect(w.weekends).toBe(2);
  });

  test("a build is refused when its totals are off from the MTA's", () => {
    const ok = {
      stations: 496,
      aboveStations: 174,
      trackKm: 140,
      weekdayRiders: 3_900_000,
      elevatorAvail: 0.96,
      elevators: 380,
      apt: 1.2,
      matchedElevators: 1,
      matchedRidership: 0.99,
      lines: 24,
      weekends: 52,
    };
    expect(checkTotals(ok)).toEqual([]);
    expect(checkTotals({ ...ok, weekdayRiders: 7_800_000 })[0]).toContain("weekday riders");
    expect(checkTotals({ ...ok, matchedElevators: 0.5 })[0]).toContain("elevator stations matched");
  });
});
