import { expect, test } from "bun:test";
import { restroomRow } from "../src/sets/restrooms";

const base = {
  name: "Bryant Park",
  kind: "Park",
  operator: "Bryant Park Corporation",
  status: "Operational",
  open: "Year Round",
  hours: "7am-10pm",
  access: "Fully Accessible",
  changing: "Yes, in women's restroom only",
  note: undefined,
  lat: "40.753600",
  lon: "-73.983200",
};

test("a list row becomes a restroom with its week read", () => {
  const r = restroomRow(base)!;
  expect(r.slice(0, 7)).toEqual([-73.9832, 40.7536, "Bryant Park", 0, "Bryant Park Corporation", 0, 0]);
  expect(r[7]?.[3]).toEqual([[420, 1320]]);
  expect(r[8]).toBe("7am-10pm");
  expect(r[11]).toBe(1);
  expect(r[12]).toBeNull();
});

test("closed restrooms stay, marked; future ones and ones off the map go", () => {
  expect(restroomRow({ ...base, status: "Closed for Construction" })![5]).toBe(1);
  expect(restroomRow({ ...base, open: "Future" })).toBeNull();
  expect(restroomRow({ ...base, lat: "0" })).toBeNull();
});

test("unreadable hours keep the text and no week", () => {
  const r = restroomRow({ ...base, hours: "Open by permit", access: "undefined", changing: undefined })!;
  expect(r[7]).toBeNull();
  expect(r[8]).toBe("Open by permit");
  expect(r[6]).toBe(3);
  expect(r[11]).toBe(3);
});
