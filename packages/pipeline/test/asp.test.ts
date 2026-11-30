import { describe, expect, test } from "bun:test";
import { cornerKey, cornerShard } from "@bludhaven/schema/asp";
import { cornersOf, csvRows, parseBroom, sidesOf, stateplaneToLonLat, type SignRow } from "../src/sets/asp";

const MON = 1 << 1,
  TUE = 1 << 2,
  WED = 1 << 3,
  THU = 1 << 4,
  FRI = 1 << 5,
  SAT = 1 << 6;

describe("sign text", () => {
  const cases: [string, ReturnType<typeof parseBroom>][] = [
    [
      "NO PARKING (SANITATION BROOM SYMBOL) MONDAY THURSDAY 8:30AM-10AM <-> (SUPERSEDES SP-369C)",
      [[MON | THU, 510, 600]],
    ],
    [
      "NO PARKING (SANITATION BROOM SYMBOL) TUESDAY FRIDAY 11:30AM-1PM --> (SUPERSEDES SP-361CA)",
      [[TUE | FRI, 690, 780]],
    ],
    [
      "NO PARKING (SANITATION BROOM SYMBOL) 7:30AM-8AM EXCEPT SUNDAY <->",
      [[MON | TUE | WED | THU | FRI | SAT, 450, 480]],
    ],
    [
      "NO PARKING (SANITATION BROOM SYMBOL) MOON & STARS (SYMBOLS) TUESDAY FRIDAY MIDNIGHT-3AM <-> (SUPERSEDES SP-841C)",
      [[TUE | FRI, 0, 180]],
    ],
    [
      "NO PARKING (SANITATION BROOM SYMBOL) 8:30-10AM MON & THURS W/SINGLE ARROW (SUPERSEDED BY PS-73BA)",
      [[MON | THU, 510, 600]],
    ],
    ["NO PARKING (SANITATION BROOM SYMBOL) 10:30AM TO NOON THURS <---> (SUPERSEDED BY PS-134B)", [[THU, 630, 720]]],
    [
      "NO PARKING (SANITATION BROOM SYMBOL) TUESDAY FRIDAY NOON-1:30PM <-> (SUPERSEDES SP-362C)",
      [[TUE | FRI, 720, 810]],
    ],
    [
      "NO PARKING (SANITATION BROOM SYMBOL) MONDAY-FRIDAY 8AM-9AM --> (SUPERSEDES SP-147CA)",
      [[MON | TUE | WED | THU | FRI, 480, 540]],
    ],
    [
      "NO PARKING (SANITATION BROOM SYMBOL) MONDAY TUESDAY THU RSDAY FRIDAY 6AM-7:30AM -->",
      [[MON | TUE | THU | FRI, 360, 450]],
    ],
    [
      "NO PARKING (SANITATION BROOM SYMBOL) TUESDAY FRIDAY 10A M-11:30AM --> (SUPERSEDES SP-847CA)",
      [[TUE | FRI, 600, 690]],
    ],
    ["NO PARKING (SANITATION BROOM SYMBOL) 11AM TO 12:30PM TUES & FRI W/SINGLE ARROW", [[TUE | FRI, 660, 750]]],
    [
      "NIGHT REGULATION (MOON & STARS SYMBOLS) NO PARKING (SANITATION BROOM SYMBOL) MIDNIGHT TO-3AM MON WED FRI <->",
      [[MON | WED | FRI, 0, 180]],
    ],
    // No times, or a template: not read.
    ["NO PARKING (SANITATION BROOM SYMBOL) <-> (SUPERSEDES SP-864C)", null],
    ['NO PARKING <----> SANITATION BROOM (SYMBOL) XYY-XYY "DAY" THRU "DAY" (TIMES & DAYS TO BE SPECIFIED)', null],
  ];
  for (const [text, want] of cases) test(text.slice(37, 90), () => expect(parseBroom(text)).toEqual(want));
});

test("State Plane feet to degrees (a Morris Avenue sign in the Bronx)", () => {
  const [lon, lat] = stateplaneToLonLat(1011276, 251737);
  expect(lon).toBeCloseTo(-73.9023, 3);
  expect(lat).toBeCloseTo(40.8576, 3);
  // The projection's origin: 984,250 ft east at 74° W.
  expect(stateplaneToLonLat(984250, 0)[0]).toBeCloseTo(-74, 6);
});

test("block sides group by rule and drop unplaced signs", () => {
  const row = (o: string, d: string, dist: string, x = "988000", y = "211000"): SignRow => ({
    order_number: o,
    borough: "Manhattan",
    on_street: "5  AVENUE",
    from_street: "WEST  33 STREET",
    to_street: "WEST  34 STREET",
    side_of_street: "W",
    sign_description: d,
    distance_from_intersection: dist,
    sign_x_coord: x,
    sign_y_coord: y,
  });
  const mon = "NO PARKING (SANITATION BROOM SYMBOL) MONDAY 8:30AM-10AM <->";
  const r = sidesOf([
    row("P-1", mon, "200", "988100", "211100"),
    row("P-1", mon.replace("<->", "-->"), "20"),
    row("P-1", "NO PARKING (SANITATION BROOM SYMBOL) TUESDAY 8:30AM-10AM <->", "300"),
    row("P-1", "NO PARKING (SANITATION BROOM SYMBOL) <->", "10"),
    row("P-2", mon, "10", "", ""),
  ]);
  expect(r.signs).toBe(5);
  expect(r.unread.size).toBe(1);
  expect(r.sides.length).toBe(2);
  expect(r.sides[0]![2]).toBe("5 AVENUE");
  // Nearest the start first.
  expect(r.sides[0]![7][0]![0]).toBeLessThan(r.sides[0]![7][1]![0]);
  expect(r.faces).toBe(1);
});

test("csv", () => {
  expect([...csvRows('a,b\n"x, ""y""",2\n')]).toEqual([{ a: 'x, "y"', b: "2" }]);
});

test("corners: where two streets meet, from the signs nearest a cross street", () => {
  const sign = "NO PARKING (SANITATION BROOM SYMBOL) MONDAY 8:30AM-10AM <->";
  const row = (on: string, from: string, side: string, dist: string, x: string, y: string): SignRow => ({
    order_number: "P-1",
    borough: "Manhattan",
    on_street: on,
    from_street: from,
    to_street: "X",
    side_of_street: side,
    sign_description: sign,
    distance_from_intersection: dist,
    sign_x_coord: x,
    sign_y_coord: y,
  });
  const shards = cornersOf([
    row("1 AVENUE", "EAST 16 STREET", "E", "30", "989000", "206000"),
    row("1 AVENUE", "EAST 16 STREET", "E", "300", "989900", "206900"),
    row("FIRST AVENUE", "EAST  16 STREET", "W", "40", "988960", "206020"),
    row("EAST 16 STREET", "1 AVENUE", "N", "500", "990000", "207000"),
  ]);
  const k = cornerKey("1st Ave", "E 16th St");
  const hit = shards[cornerShard(k)]![k]!;
  expect(hit).toHaveLength(1);
  expect(hit[0]![0]).toBe(1);
  // The average of the two signs within 120 ft of the corner; the far ones are left out.
  const [a, b] = [stateplaneToLonLat(989000, 206000), stateplaneToLonLat(988960, 206020)];
  expect(hit[0]![1]).toBeCloseTo((a[0] + b[0]) / 2, 4);
  expect(hit[0]![2]).toBeCloseTo((a[1] + b[1]) / 2, 4);
});
