import { expect, test } from "bun:test";
import { HELP_FLAG } from "@bludhaven/schema/help";
import {
  coolingPlace,
  coolingSeason,
  dropIn,
  hhPlace,
  hhWalkIn,
  mergeNear,
  phoneOf,
  sameAcross,
  scheduleOf,
  SOURCES,
  tidyName,
  toSet,
} from "../src/sets/help";

const src = (id: string) => SOURCES.find((s) => s.id === id)!;

test("HRA offices: hours from the comments, the first phone before the fax", () => {
  const p = src("9d9t-bmk7").row({
    name: "HRA Benefits Access Center Crotona",
    address: "1910 Monterey Avenue",
    hours: "Monday-Friday 8:30am to 5:00pm",
    phone: "Phone: 929-252-7310 | 929-252-7311 Fax: 917-639-2474",
    lat: "40.846932",
    lon: "-73.895099",
  })!;
  expect(p.kind).toBe("benefits");
  expect(p.phone).toBe("929-252-7310");
  expect(p.schedules?.[0]?.week?.[1]).toEqual([[510, 1020]]);
  expect(p.schedules?.[0]?.week?.[0]).toEqual([]);
});

test("a row outside the city or without a name is dropped", () => {
  expect(src("tc6u-8rnp").row({ name: "X", lat: "0", lon: "0" })).toBeNull();
  expect(src("tc6u-8rnp").row({ name: "", lat: "40.8", lon: "-73.9" })).toBeNull();
});

test("drop-in centers: around the clock, or daytime and around the clock in winter", () => {
  const always = dropIn({
    name: "9th Street Drop-In",
    hours: "Open 24 hours a day, seven days a week.",
    lat: "40.7646",
    lon: "-73.9886",
  })!;
  expect(always.flags & HELP_FLAG.always).toBeTruthy();
  const day = dropIn({
    name: "Olivieri",
    hours: "Open from 7:30 a.m.-8:30 p.m. This program remain open 24 hours during winter months",
    lat: "40.7491",
    lon: "-73.994",
  })!;
  expect(day.flags & HELP_FLAG.always).toBe(0);
  expect(day.flags & HELP_FLAG.winter24).toBeTruthy();
  expect(day.schedules?.[0]?.week?.[3]).toEqual([[450, 1230]]);
});

test("libraries and LinkNYC are Wi-Fi; kiosks are small and always on", () => {
  const k = src("n6c5-95xh").row({
    address: "75-20 ASTORIA BOULEVARD",
    status: "Live",
    lat: "40.742636",
    lon: "-73.912044",
  })!;
  expect(k.kind).toBe("wifi");
  expect(k.name).toBe("LinkNYC, 75-20 Astoria Boulevard");
  expect(k.flags & HELP_FLAG.small && k.flags & HELP_FLAG.always).toBeTruthy();
  expect(src("ji82-xba5").row({ name: "FORT WASHINGTON LIBRARY", lat: "40.84", lon: "-73.94" })!.name).toBe(
    "Fort Washington Library",
  );
});

test("helpers", () => {
  expect(phoneOf("(718) 665-4300")).toBe("718-665-4300");
  expect(phoneOf("")).toBeNull();
  expect(scheduleOf("Call for hours")).toBeNull();
  expect(tidyName("Crotona SNAP Center")).toBe("Crotona SNAP Center");
  expect(tidyName("STAVROS NIARCHOS FOUNDATION LIBRARY (SNFL)")).toBe("Stavros Niarchos Foundation Library (SNFL)");
});

test("the set indexes kinds, subs and sources, sorted by kind then name", () => {
  const a = src("bmxf-3rd4").row({ name: "B Drop-In", hours: "Open 24 hours", lat: "40.7", lon: "-73.9" })!;
  const b = src("tc6u-8rnp").row({ name: "A SNAP", hours: "Monday-Friday 9am-5pm", lat: "40.8", lon: "-73.9" })!;
  const set = toSet(
    [
      { src: 1, p: a },
      { src: 0, p: b },
    ],
    [
      { id: "x", agency: "X", name: "X", url: "u", as_of: "2026-11-30" },
      { id: "y", agency: "Y", name: "Y", url: "u", as_of: "2026-11-30" },
    ],
  );
  expect(set.rows.map((r) => r[4])).toEqual(["B Drop-In", "A SNAP"]); // shelter before benefits
  expect(set.subs).toEqual(["Drop-in center", "SNAP center"]);
  expect(set.rows[1]![3]).toBe(1);
  expect(set.rows[0]![12]).toBe(1);
});

test("a Food Help NYC program: tags lead the note, unsure hours say call ahead", async () => {
  const { foodPlace } = await import("../src/sets/help");
  const p = foodPlace({
    lon: -73.9,
    lat: 40.8,
    sub: "Food pantry",
    name: "St. Paul's Pantry",
    address: "1 Main St, Bronx",
    phone: null,
    link: null,
    schedules: [{ what: "Pantry", week: [[], [], [], [], [], [], [[600, 720]]], nth: [0, 0, 0, 0, 0, 0, 0b101] }],
    hours: null,
    note: "Basement",
    tags: ["Halal"],
    unsure: 1,
  });
  expect(p.note).toBe("Halal. Basement");
  expect(p.flags & HELP_FLAG.check).toBeTruthy();
  expect(p.schedules?.[0]?.nth?.[6]).toBe(0b101);
});

test("NYC Health + Hospitals: one place per site, the emergency room from the acute-care listing", () => {
  const clean = hhPlace({ name: "BELLEVUE HOSPITAL CENTER", type: "HOSPITAL", address: "462 FIRST AVENUE", lat: "40.7392", lon: "-73.9755" })!;
  const acute = hhPlace({ name: "BELLEVUE HOSPITAL CENTER", type: "ACUTE CARE HOSPITAL", address: "462 FIRST AVENUE NEW YORK, NY", lat: "40.7393", lon: "-73.9754" })!;
  const center = hhPlace({ name: "GOUVERNEUR HEALTHCARE SERVICES", type: "DIAGNOSTIC & TREATMENT CENTER", lat: "40.7131", lon: "-73.9879" })!;
  expect(clean.sub).toBe("Public hospital");
  expect(center.sub).toBe("Community health center");
  expect(center.flags & HELP_FLAG.always).toBe(0);
  const [one, ...rest] = mergeNear([clean, acute, center], 150);
  expect(rest).toHaveLength(1);
  expect(one!.name).toBe("Bellevue Hospital Center");
  expect(one!.address).toBe("462 FIRST AVENUE");
  expect(one!.flags & HELP_FLAG.always).toBeTruthy();
  expect(one!.note).toStartWith("Emergency room open 24 hours");
});

test("a specialty hospital with no acute-care listing doesn't claim an emergency room", () => {
  const p = hhPlace({ name: "HENRY J. CARTER SPECIALTY HOSPITAL", type: "HOSPITAL", lat: "40.8", lon: "-73.94" })!;
  expect(p.flags & HELP_FLAG.always).toBe(0);
  expect(p.note).not.toContain("Emergency room");
  // Long-term care, admitted by referral: not a place to walk in for free care.
  expect(hhWalkIn(p)).toBe(false);
  const bellevue = mergeNear(
    [
      hhPlace({ name: "BELLEVUE HOSPITAL CENTER", type: "HOSPITAL", address: "462 FIRST AVENUE", lat: "40.7392", lon: "-73.9755" })!,
      hhPlace({ name: "BELLEVUE HOSPITAL CENTER", type: "ACUTE CARE HOSPITAL", lat: "40.7393", lon: "-73.9754" })!,
    ],
    150,
  );
  expect(bellevue.filter(hhWalkIn)).toHaveLength(1);
  expect(hhWalkIn(hhPlace({ name: "GOUVERNEUR HEALTHCARE SERVICES", type: "DIAGNOSTIC & TREATMENT CENTER", lat: "40.7131", lon: "-73.9879" })!)).toBe(true);
});

test("cooling centers: weekly hours from the layer, open only in a heat emergency, summer only", () => {
  const p = coolingPlace(
    {
      Facility_name: "Midtown Library Cooling Center",
      Address: "1 SAMPLE AVENUE",
      Borough_name: "Manhattan",
      Phone: "(212) 555-0100",
      Pet_friendly: "Yes",
      Accessible: "Yes",
      cc_mon_open1: "09:00 AM",
      cc_mon_close1: "09:00 PM",
      cc_sun_open1: "10:00 AM",
      cc_sun_close1: "07:00 PM",
    },
    { x: -73.9677, y: 40.7565 },
  )!;
  expect(p.kind).toBe("shelter");
  expect(p.sub).toBe("Cooling center");
  expect(p.flags & HELP_FLAG.activated).toBeTruthy();
  expect(p.schedules?.[0]?.week?.[1]).toEqual([[540, 1260]]);
  expect(p.schedules?.[0]?.week?.[0]).toEqual([[600, 1140]]);
  expect(p.schedules?.[0]?.week?.[2]).toEqual([]);
  expect(p.address).toBe("1 SAMPLE AVENUE, Manhattan");
  expect(p.phone).toBe("212-555-0100");
  expect(p.note).toContain("Pets welcome");
  expect(coolingSeason(new Date("2026-07-15T12:00:00Z"))).toBe(true);
  expect(coolingSeason(new Date("2026-11-30T12:00:00Z"))).toBe(false);
});

test("Family Justice Centers: named by borough, weekday hours from 'M-F - 9 AM - 5 PM'", () => {
  const p = src("xggi-kgx9").row({
    boro: "Bronx",
    name: "Family Justice Center",
    address: "198 E. 161st Street",
    phone: "718-508-1220",
    hours: "M-F - 9 AM - 5 PM",
    lat: "40.826354",
    lon: "-73.921024",
  })!;
  expect(p.kind).toBe("legal");
  expect(p.name).toBe("Family Justice Center, Bronx");
  expect(p.schedules?.[0]?.week?.[1]).toEqual([[540, 1020]]);
  expect(p.schedules?.[0]?.week?.[0]).toEqual([]);
  expect(p.schedules?.[0]?.week?.[6]).toEqual([]);
});

test("hours that name days the parser can't read aren't taken as every day", () => {
  expect(scheduleOf("Tuesdays and alternate Fridays, 10 AM - 2 PM")).toBeNull();
});

test("HRA back offices (referral-only, call centers) are left off the map", () => {
  const bac = src("9d9t-bmk7");
  const at = { lat: "40.7362", lon: "-73.9879" };
  expect(bac.row({ ...at, name: "Special Project Center", hours: "Primarily serves ACS youth that have been referred." })).toBeNull();
  expect(bac.row({ ...at, name: "Family Services Call Center, Bronx Satellite", hours: "Monday-Friday 8:30am to 5:00pm" })).toBeNull();
  expect(bac.row({ ...at, name: "Transportation Unit", hours: "" })).toBeNull();
  expect(bac.row({ ...at, name: "HRA Benefits Access Center Lower Manhattan", hours: "Monday-Friday 8:30am to 5:00pm" })).not.toBeNull();
  expect(bac.row({ ...at, name: "Refugee and Immigrant Service Center", hours: "" })).not.toBeNull();
});

test("one office carried by two HRA lists shows once", () => {
  const row = { name: "Benefits Access Center Lower Manhattan", address: "1 Centre St", lat: "40.7130", lon: "-74.0040" };
  const snap = src("tc6u-8rnp").row({ ...row, phone: "718-555-0100" })!;
  const bac = src("9d9t-bmk7").row({ ...row, lat: "40.7131", hours: "Monday to Friday, 8:30 AM to 5 PM" })!;
  const other = src("9d9t-bmk7").row({ ...row, name: "Benefits Access Center Crotona", lat: "40.84" })!;
  const out = sameAcross([{ src: 0, p: snap }, { src: 1, p: bac }, { src: 1, p: other }]);
  expect(out.length).toBe(2);
  expect(out[0]!.p.phone).toBe("718-555-0100");
  expect(out[0]!.p.hours).toContain("8:30");
});
