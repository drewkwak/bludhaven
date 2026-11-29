import { expect, test } from "bun:test";
import { moved, mostMoved } from "../src/lib/changeSince";

const years = [2008, 2009, 2010, 2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019];
const flat = years.map(() => 1000);

test("a place that doubled while the city held leads", () => {
  const place = years.map((y) => (y < 2014 ? 20 : 40));
  const m = moved("a", { years, place, city: flat }, 2010, 2019)!;
  expect(m.from).toBe(2010);
  expect(m.pc).toBe(100);
  expect(m.cc).toBe(0);
  expect(m.rel).toBe(2);
});

test("a citywide rise is not the place's", () => {
  const city = years.map((y) => (y < 2014 ? 1000 : 2000));
  const place = years.map((y) => (y < 2014 ? 20 : 40));
  const m = moved("b", { years, place, city }, 2010, 2019)!;
  expect(m.rel).toBe(1);
  expect(mostMoved([m])).toEqual([]);
});

test("too few records, or a series that starts late, is left out", () => {
  expect(moved("c", { years, place: years.map(() => 3), city: flat }, 2010, 2019)).toBeUndefined();
  const late = years.map((y) => (y < 2015 ? null : 1000));
  expect(moved("d", { years, place: years.map(() => 50), city: late }, 2010, 2019)).toBeUndefined();
});

test("falls rank beside rises by how far they stray", () => {
  const down = moved("down", { years, place: years.map((y) => (y < 2014 ? 90 : 30)), city: flat }, 2010, 2019);
  const up = moved("up", { years, place: years.map((y) => (y < 2014 ? 50 : 100)), city: flat }, 2010, 2019);
  expect(mostMoved([up, down]).map((x) => x.ds)).toEqual(["down", "up"]);
});
