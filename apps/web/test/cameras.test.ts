import { describe, expect, test } from "bun:test";
import palettes from "@bludhaven/ui/palettes.json";
import {
  asksAllCameras,
  asksFlock,
  makersAsked,
  makersOf,
  cameraView,
  camerasNear,
  compass,
  countsIn,
  metres,
  operatorColors,
  osmUrl,
  tally,
  topNtas,
  wedge,
  type CameraSet,
} from "../src/lib/cameras";
import { cameraQuery, cameraWords } from "../src/lib/askLocal";
import { parseQuestion } from "../src/lib/parse";
import type { Places } from "../src/lib/data";

const set: CameraSet = {
  v: 1,
  as_of: { openstreetmap: "2026-11-29" },
  attribution: "© OpenStreetMap contributors",
  licence: "ODbL 1.0",
  note: "Not complete.",
  operators: ["NYC DOT", "NYPD", "Not recorded"],
  makers: ["Flock Safety", "Ekin"],
  cameras: [
    [-73.92, 40.7, 90, 0, 0, "n1", "2026-10-01"],
    [-73.9205, 40.7, null, 1, 1, "n2", null],
    [-73.95, 40.75, 180, 2, 0, "w3", "2025-01-01"],
  ],
  nta: { BK0401: [1, 1, 0], BK0402: [0, 0, 2], MN0101: [0, 0, 0] },
  city: { nyc: [1, 1, 1] },
};

describe("cameras", () => {
  test("a wedge opens the way the camera faces", () => {
    const east = wedge(-73.92, 40.7, 90);
    expect(east[0]).toEqual([-73.92, 40.7]);
    expect(east.at(-1)).toEqual([-73.92, 40.7]);
    // Every far point is east of the camera, and the middle one is about 60 m out.
    for (const p of east.slice(1, -1)) expect(p[0]).toBeGreaterThan(-73.92);
    expect(Math.round(metres([-73.92, 40.7], east[4]!))).toBe(60);
    const north = wedge(-73.92, 40.7, 0);
    for (const p of north.slice(1, -1)) expect(p[1]).toBeGreaterThan(40.7);
  });

  test("pins for every camera, wedges only where the direction is known", () => {
    const v = cameraView(set);
    expect(v.points.features).toHaveLength(3);
    expect(v.wedges.features).toHaveLength(2);
    expect(v.byOperator).toEqual([1, 1, 1]);
    expect(v.colors).toEqual([palettes.dark.overlay, palettes.dark.change[6]!, palettes.dark.mapDot]);
  });

  test("operators get palette colors, unknown ones the dot gray", () => {
    expect(operatorColors(["MTA", "MTA Bridges and Tunnels", "Someone"])).toEqual([
      palettes.dark.change[0]!,
      palettes.dark.change[0]!,
      palettes.dark.mapDot,
    ]);
  });

  test("near a point, nearest first, within the radius only", () => {
    const near = camerasNear(set, [-73.9201, 40.7], 400);
    expect(near.map((x) => x.row[5])).toEqual(["n1", "n2"]);
    expect(
      tally(
        set,
        near.map((x) => x.row),
      ),
    ).toEqual([1, 1, 0]);
  });

  test("counts in places sum their parts", () => {
    expect(countsIn(set, "nta", ["BK0401", "BK0402"])).toEqual([1, 1, 2]);
    expect(countsIn(set, "nta", ["QN9999"])).toEqual([0, 0, 0]);
    expect(countsIn(set, "zip", ["11206"])).toBeUndefined();
  });

  test("OpenStreetMap pages and compass words", () => {
    expect(osmUrl("n123")).toBe("https://www.openstreetmap.org/node/123");
    expect(osmUrl("w9")).toBe("https://www.openstreetmap.org/way/9");
    expect(compass(209)).toBe("southwest");
    expect(compass(355)).toBe("north");
  });

  test("makers, most first, unrecorded last; Flock and wider camera words", () => {
    const rows = [...set.cameras, [-73.9, 40.7, null, 0, 0, "n9", null] as (typeof set.cameras)[number]];
    expect(makersOf(set, rows)).toEqual([
      { name: "Flock Safety", n: 3 },
      { name: "Ekin", n: 1 },
    ]);
    expect(asksFlock("any flock cameras near me")).toBe(true);
    expect(asksFlock("deflock map")).toBe(true);
    expect(asksFlock("flockton ave")).toBe(false);
    expect(asksAllCameras("surveillance cameras in Bushwick")).toBe(true);
    expect(asksAllCameras("license plate readers")).toBe(false);
  });

  test("a Flock question picks Flock's cameras out on the map", () => {
    expect(makersAsked(set, "flock cameras")).toEqual([0]);
    expect(makersAsked(set, "license plate readers")).toEqual([]);
    expect(cameraView(set).points.features.map((f) => f.properties.mk)).toEqual([0, 1, 0]);
  });

  test("the neighborhoods with the most", () => {
    const places = {
      nta: { BK0401: ["Bushwick (West)", "Brooklyn", 0, 0], BK0402: ["Bushwick (East)", "Brooklyn", 0, 0] },
    } as unknown as Places;
    const top = topNtas(set.nta!, places, 2);
    expect(top.map((x) => x.n)).toEqual([2, 2]);
    expect(top.map((x) => x.id).sort()).toEqual(["BK0401", "BK0402"]);
  });
});

describe("asking about cameras", () => {
  const places = { tract: {}, borough: {}, nta: {}, zip: {} } as unknown as Places;
  test.each([
    "flock cameras",
    "license plate readers",
    "Surveillance cameras near Bushwick",
    "where are the ALPRs",
    "license-plate scanners",
  ])("%s turns the camera layer on", (q) => {
    expect(cameraWords(q)).toBe(true);
    expect(parseQuestion(q, places).patch.layers).toEqual(["alpr", "boro"]);
  });

  test("NYPD plate readers are cameras, not crime", () => {
    expect(parseQuestion("nypd license plate readers", places).patch.layers?.[0]).toBe("alpr");
  });

  test("camera words make it a question for the count panel", () => {
    const none = { sel: [], focus: undefined };
    expect(cameraQuery("how many flock cameras are in Bushwick", none)?.measures).toEqual([{ dataset: "alpr" }]);
    expect(cameraQuery("surveillance cameras near 350 5th Ave", none)?.op).toBe("records");
    expect(cameraQuery("flock cameras", none)?.entities[0]).toEqual({ kind: "city", id: "nyc" });
    expect(cameraQuery("how many restaurants", none)).toBeUndefined();
  });

  test("near me takes the place on screen", () => {
    expect(
      cameraQuery("any license plate readers near me", { sel: ["nta:BK0401"], focus: undefined })?.entities[0],
    ).toEqual({ kind: "nta", id: "BK0401" });
  });
});
