import { expect, test } from "bun:test";
import { catMapping } from "../src/cubes/points/build";
import { TIER1_SOURCES } from "../src/sources/points/sources";
import { fatalShootings, lonLat, murderIncidents, premise, shootingIncidents } from "../src/sets/violence";

test("points are NYPD's, kept to four decimals, either way round, and only inside the city", () => {
  expect(lonLat("40.68123", "-73.94456")).toEqual([-73.9446, 40.6812]);
  expect(lonLat("-73.94456", "40.68123")).toEqual([-73.9446, 40.6812]);
  expect(lonLat("", "-73.9")).toBeNull();
  expect(lonLat("0", "0")).toBeNull();
});

test("NYPD's place descriptions read as a few plain words", () => {
  expect(premise("RESIDENCE - PUBLIC HOUSING")).toBe("Public housing");
  expect(premise("MULTI DWELL - PUBLIC HOUS")).toBe("Public housing");
  expect(premise("MULTI DWELL - APT BUILD")).toBe("Home");
  expect(premise("STREET")).toBe("Street");
  expect(premise("BAR/NIGHT CLUB")).toBe("Business");
  expect(premise("PARKING LOT/GARAGE (PUBLIC)")).toBe("Parking lot");
  expect(premise("(null)")).toBeUndefined();
});

test("a murder is one point by month; a shooting with three people shot is one point, fatal if anyone died", () => {
  const m = murderIncidents([
    {
      key: "1",
      date: "2024-07-04T00:00:00.000",
      lat: "40.68",
      lon: "-73.94",
      pct: "79",
      prem: "STREET",
      inout: "FRONT OF",
    },
    {
      key: "1",
      date: "2024-07-04T00:00:00.000",
      lat: "40.68",
      lon: "-73.94",
      pct: "79",
      prem: "STREET",
      inout: "FRONT OF",
    },
    { key: "2", date: "2009-01-01T00:00:00.000", lat: "40.68", lon: "-73.94" },
    { key: "3", date: "2024-08-01T00:00:00.000", lat: null, lon: null },
  ]);
  expect(m).toEqual([{ t: "murder", m: "2024-07", x: -73.94, y: 40.68, pct: 79, w: "Street", io: "outside" }]);
  const row = {
    key: "K",
    date: "2023-05-02T00:00:00.000",
    lat: "40.8",
    lon: "-73.9",
    pct: "40",
    prem: "MULTI DWELL - PUBLIC HOUS",
    inout: "INSIDE",
  };
  const s = shootingIncidents([
    { ...row, fatal: "false" },
    { ...row, fatal: "true" },
    { ...row, fatal: "false" },
    { ...row, key: "L", fatal: "N" },
  ]);
  expect(s).toEqual([
    { t: "shooting", m: "2023-05", x: -73.9, y: 40.8, pct: 40, w: "Public housing", io: "inside", f: 1, v: 3 },
    { t: "shooting", m: "2023-05", x: -73.9, y: 40.8, pct: 40, w: "Public housing", io: "inside" },
  ]);
});

test("crime types: murder always gets its own category and NYPD's clipped names read plainly", () => {
  const s = TIER1_SOURCES.find((x) => x.dataset === "crimetypes")!;
  const ranked = [
    "PETIT LARCENY",
    "HARRASSMENT 2",
    "ASSAULT 3 & RELATED OFFENSES",
    "CRIMINAL MISCHIEF & RELATED OF",
    "GRAND LARCENY",
    ...Array.from({ length: 20 }, (_, i) => `OTHER THING ${i}`),
    "MURDER & NON-NEGL. MANSLAUGHTER",
    "ABORTION",
  ];
  const m = catMapping(s, ranked);
  expect(m.get("MURDER & NON-NEGL. MANSLAUGHTER")).toEqual({ key: "murder", label: "Murder" });
  expect(m.get("CRIMINAL MISCHIEF & RELATED OF")).toEqual({ key: "vandalism", label: "Vandalism" });
  expect(m.get("ABORTION")?.key).toBe("other");
});

test("a shooting is fatal when a murder complaint is recorded beside it that day or the next", () => {
  const shots = [
    { key: "A", date: "2024-03-01T00:00:00.000", lat: "-73.9", lon: "40.8" },
    { key: "B", date: "2024-03-01T00:00:00.000", lat: "40.7", lon: "-73.95" },
    { key: "C", date: "2024-03-01T00:00:00.000", lat: "40.6", lon: "-73.95" },
  ];
  const murders = [
    { date: "2024-03-02T00:00:00.000", lat: "40.801", lon: "-73.901" },
    { date: "2024-03-05T00:00:00.000", lat: "40.7", lon: "-73.95" },
    { date: "2024-03-01T00:00:00.000", lat: "40.62", lon: "-73.95" },
  ];
  expect([...fatalShootings(shots, murders)]).toEqual(["A"]);
});

test("NYPD's own murder flag decides wherever the archive has the incident", () => {
  const shots = [
    { key: "A", date: "2017-03-01T00:00:00.000", lat: "40.8", lon: "-73.9" },
    { key: "B", date: "2017-03-01T00:00:00.000", lat: "40.7", lon: "-73.95" },
  ];
  const murders = [{ date: "2017-03-01T00:00:00.000", lat: "40.7", lon: "-73.95" }];
  const flagged = new Map([
    ["A", true],
    ["B", false],
  ]);
  expect([...fatalShootings(shots, murders, flagged)]).toEqual(["A"]);
});
