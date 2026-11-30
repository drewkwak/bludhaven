import { expect, test } from "bun:test";
import {
  addressOf,
  foodRow,
  LAST_WEEK,
  mergeSites,
  nameOf,
  noteText,
  phoneOf,
  rawOf,
  readNote,
  weekOf,
  type FoodRaw,
} from "../src/sets/food";

const SAT = 6;
const WED = 3;
const THU = 4;
const satWeek = weekOf("sat1000-1200").week;

const raw = (over: Partial<Record<number, unknown>> = {}): FoodRaw => {
  const r: FoodRaw = [
    -73.9851,
    40.7484,
    "HOLY APOSTLES SOUP KITCHEN PANTRY",
    "FP",
    "SK",
    "(212) 555-0100",
    "296 9th Ave, New York",
    10001,
    "",
    "tue0930-1100",
    "mon1030-1230 fri1030-1230",
    "",
    "",
  ];
  for (const [k, v] of Object.entries(over)) (r as unknown[])[Number(k)] = v;
  return r;
};

test("the layer's attributes read into the saved shape", () => {
  const r = rawOf({
    lon: -73.905672642358,
    lat: 40.862216353818,
    program: "CHURCH OF ST. NICHOLAS",
    type_fp: "FP",
    type_sk: null,
    org_phone: "(718) 555-0100",
    distadd: "2345 University Ave, Bronx, New York, 10468",
    distzip: 10468,
    dist_location_info: " BASEMENT",
    fp_tue_open1: "09:00 AM",
    fp_tue_close1: "11:00 AM",
    fp_sat_open1: "01:30 PM",
    fp_sat_close1: "04:30 PM",
    fp_notes: null,
  });
  expect(r).toEqual([
    -73.905673,
    40.862216,
    "CHURCH OF ST. NICHOLAS",
    "FP",
    "",
    "(718) 555-0100",
    "2345 University Ave, Bronx",
    "10468",
    "BASEMENT",
    "tue0900-1100 sat1330-1630",
    "",
    "",
    "",
  ]);
});

test("hours read into a Sunday-first week, with the list's slips mended", () => {
  expect(weekOf("tue0900-1100 sat1330-1630").week).toEqual([[], [], [[540, 660]], [], [], [], [[810, 990]]]);
  // "9:00 AM - 5:00 AM" closes at 5 PM; "2:00 AM - 4:00 PM" opens at 2 PM.
  expect(weekOf("tue0900-0500").week[2]).toEqual([[540, 1020]]);
  expect(weekOf("mon0200-1600").week[1]).toEqual([[840, 960]]);
  // A slot that closes as it opens has no closing time.
  expect(weekOf("sat1300-1300")).toEqual({ week: [[], [], [], [], [], [], []], starts: [[6, 780]] });
});

test("weeks of the month from the list's notes", () => {
  expect(readNote("1ST & 3RD SATURDAY ONLY", satWeek).nth?.[SAT]).toBe(0b101);
  expect(readNote("ONLY OPEN THE 2ND & 4TH SATURDAY OF THE MONTH", satWeek).nth?.[SAT]).toBe(0b1010);
  expect(readNote("Saturday 2nd & 4th", satWeek).nth?.[SAT]).toBe(0b1010);
  expect(readNote("Last Saturday of the month", satWeek).nth?.[SAT]).toBe(LAST_WEEK);
  expect(readNote("ONLY OPEN ON THE 1ST & 3RD", satWeek).nth?.[SAT]).toBe(0b101);
  expect(readNote("Food Pantry FRI (1,3) 10AM-12PM", weekOf("fri1000-1200").week).nth?.[5]).toBe(0b101);
  // Two days, each with its own weeks.
  const tueSat = weekOf("tue1300-1500 sat0900-1300").week;
  const both = readNote("ONLY OPEN 1ST & 3RD TUE and 2ND & 4TH SAT OF THE MONTH", tueSat).nth!;
  expect([both[2], both[SAT]]).toEqual([0b101, 0b1010]);
  // A day named with no weeks is every week.
  const k = readNote("DISTRIBUTES TUESDAYS AND 1ST THURSDAY", weekOf("tue1230-1430 thu1700-1900").week).nth!;
  expect([k[2], k[THU]]).toEqual([0, 1]);
});

test("every week but the 5th, and all four weeks, read as they mean", () => {
  const wt = weekOf("wed0900-1100 thu1500-1800").week;
  const r = readNote("NOT OPEN ON THE 5TH WED or THUR OF THE MONTH", wt).nth!;
  expect([r[WED], r[THU]]).toEqual([0b1111, 0b1111]);
  expect(readNote("1st 2nd 3rd 4th Saturdays", satWeek).nth?.[SAT]).toBe(0b1111);
  expect(readNote("1ST, 2ND, 3RD, 4TH, 5TH SATURDAY", satWeek).nth).toBeNull();
});

test("notes the masks can't hold are kept and flagged, not guessed", () => {
  for (const n of [
    "EVERY OTHER THURSDAY ONLY",
    "NOTE: FRI & SUN APPT ONLY",
    "(TUESDAYS SENIORS ONLY)",
    "1-3pm is 2nd Saturday only",
    "ONLY OPEN 2 LAST SATURDAYS OF THE MONTH",
  ])
    expect(readNote(n, weekOf("tue1000-1200 thu1000-1200 sat1000-1500").week)).toEqual({ nth: null, unsure: true });
  // A note naming a day the hours don't open is a contradiction: flagged.
  expect(readNote("3RD FRI ONLY", satWeek)).toEqual({ nth: null, unsure: true });
  // A note that only repeats the hours says nothing.
  expect(readNote("Food Pantry SAT 9AM-1PM", satWeek)).toEqual({ nth: null, unsure: false });
});

test("names and streets in title case, acronyms and abbreviations kept", () => {
  expect(nameOf("CHURCH OF ST. NICHOLAS OF TOLENTINE")).toBe("Church of St. Nicholas of Tolentine");
  expect(nameOf("ST. JEROME H.A.N.D.S. COMMUNITY CENTER")).toBe("St. Jerome H.A.N.D.S. Community Center");
  expect(nameOf("CCCS BRONX FOOD PANTRY")).toBe("CCCS Bronx Food Pantry");
  expect(nameOf("MAKE THE ROAD NEW YORK              (BK)")).toBe("Make the Road New York");
  expect(nameOf("MUNA SOCIAL SERVICE INC (FPH)")).toBe("Muna Social Service Inc");
  expect(nameOf("ST. NICHOLAS OF TOLENTINE CHURCH- F.P.")).toBe("St. Nicholas of Tolentine Church");
  expect(nameOf("NORTHEAST BROOKLYN HOUSING DEVELOPMENT CORPORATION (83344)")).toBe(
    "Northeast Brooklyn Housing Development Corporation",
  );
  expect(nameOf("BETHEL AME CHURCH")).toBe("Bethel AME Church");
  expect(addressOf("167 EAST 43rd St, Brooklyn", "11203")).toBe("167 East 43rd St, Brooklyn");
  expect(addressOf("91 Claremont Ave, New York", "10027")).toBe("91 Claremont Ave, Manhattan");
  expect(addressOf("3232 LURTING AVENUE, BX 10469", "10469")).toBe("3232 Lurting Avenue, Bronx");
  expect(addressOf("88-28 161st St, Jamaica", "11432")).toBe("88-28 161st St, Jamaica");
});

test("phones with extensions; notes in capitals in sentence case", () => {
  expect(phoneOf("(212) 222-3882,107")).toBe("(212) 222-3882 ext. 107");
  expect(phoneOf("")).toBeNull();
  expect(noteText("EVERY OTHER THURSDAY ONLY")).toBe("Every other Thursday only");
  expect(noteText("ONLY OPEN 2 LAST SATURDAYS OF THE MONTH")).toBe("Only open 2 last Saturdays of the month");
  expect(noteText("4th Friday")).toBe("4th Friday");
});

test("a program becomes a Help row with both schedules", () => {
  const r = foodRow(raw())!;
  expect(r.sub).toBe("Pantry and kitchen");
  expect(r.name).toBe("Holy Apostles Soup Kitchen Pantry");
  expect(r.address).toBe("296 9th Ave, Manhattan");
  expect(r.schedules.map((s) => s.what)).toEqual(["Pantry", "Kitchen"]);
  expect(r.schedules[1]!.week[1]).toEqual([[630, 750]]);
  expect(r.unsure).toBe(0);
  expect(foodRow(raw({ 4: "", 10: "" }))!.sub).toBe("Food pantry");
  expect(foodRow(raw({ 3: "FPK" }))!.tags).toEqual(["Kosher"]);
  // A neighborhood in the location line is dropped; a floor stays.
  expect(foodRow(raw({ 8: "LONG ISLAND CITY" }))!.note).toBeNull();
  expect(foodRow(raw({ 8: "2ND FLOOR" }))!.note).toBe("2nd Floor");
  expect(foodRow(raw({ 0: 0 }))).toBeNull();
  expect(foodRow(raw({ 9: "", 10: "" }))).toBeNull();
});

test("a pantry and a kitchen listed apart at one door are one place", () => {
  const fp = foodRow(raw({ 2: "CHURCH OF GOD PROPHECY (FP)", 4: "", 10: "" }))!;
  const sk = foodRow(raw({ 2: "CHURCH OF GOD PROPHECY (SK)", 3: "", 9: "" }))!;
  const other = foodRow(raw({ 2: "ANOTHER PANTRY", 0: -73.9, 4: "", 10: "" }))!;
  const m = mergeSites([fp, sk, other]);
  expect(m.length).toBe(2);
  expect(m[0]!.sub).toBe("Pantry and kitchen");
  expect(m[0]!.schedules.map((s) => s.what)).toEqual(["Pantry", "Kitchen"]);
});
