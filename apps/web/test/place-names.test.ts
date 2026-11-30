import { describe, expect, test } from "bun:test";
import { parseQuestion, unknownPlace } from "../src/lib/parse";
import type { Places } from "../src/lib/data";

// NTA names as the city writes them (place audit H and I).
const places = {
  tract: {},
  borough: { "4": ["Queens", -73.8, 40.7] },
  nta: {
    QN0101: ["Astoria (North)-Ditmars-Steinway", "Queens", -73.91, 40.775],
    QN0103: ["Astoria (Central)", "Queens", -73.92, 40.765],
    QN0104: ["Astoria (East)-Woodside (North)", "Queens", -73.91, 40.76],
    QN0191: ["Astoria Park", "Queens", -73.92, 40.78],
    MN0501: ["Midtown South-Flatiron-Union Square", "Manhattan", -73.99, 40.745],
    MN0502: ["Midtown-Times Square", "Manhattan", -73.985, 40.757],
    QN1401: ["Far Rockaway-Bayswater", "Queens", -73.75, 40.6],
    QN1402: ["Rockaway Beach-Arverne-Edgemere", "Queens", -73.8, 40.59],
    QN1403: ["Breezy Point-Belle Harbor-Rockaway Park-Broad Channel", "Queens", -73.87, 40.57],
    QN1491: ["Rockaway Community Park", "Queens", -73.78, 40.6],
    QN8381: ["John F. Kennedy International Airport", "Queens", -73.78, 40.64],
    BK0101: ["Brooklyn Heights", "Brooklyn", 0, 0],
    BK0102: ["Crown Heights (North)", "Brooklyn", 0, 0],
    BK0103: ["Washington Heights (South)", "Manhattan", 0, 0],
    BK0104: ["Jackson Heights", "Queens", 0, 0],
    BK0105: ["Prospect Heights", "Brooklyn", 0, 0],
    BK0702: ["Sunset Park (Central)", "Brooklyn", -74.0, 40.645],
    BK0703: ["Sunset Park (East)-Borough Park (West)", "Brooklyn", -73.995, 40.64],
    BK1891: ["Shirley Chisholm State Park", "Brooklyn", -73.87, 40.63],
  },
  zip: {},
} as unknown as Places;
const at = (q: string) => parseQuestion(q, places).place;

describe("a neighborhood name covers every NTA it is split into", () => {
  test("a side in brackets or after the name is still the name", () => {
    expect(at("rats in astoria")).toMatchObject({ id: "QN0101+QN0103+QN0104", name: "Astoria" });
    expect(at("crime in midtown")).toMatchObject({ id: "MN0501+MN0502", name: "Midtown" });
    expect(at("astoria park")?.id).toBe("QN0191");
  });
  test("a word a few NTA names share, homes first, and none for a word many share", () => {
    expect(at("rent in the rockaways")).toMatchObject({ id: "QN1401+QN1402+QN1403", name: "Rockaways" });
    expect(at("rent in heights")).toBeUndefined();
  });
  test("a side in brackets or a park's word is no place of its own (QA-219, QA-220)", () => {
    expect(at("rats near grand central")).toBeUndefined();
    expect(at("is it safe near the empire state building")).toBeUndefined();
    expect(at("rats in sunset park")?.id).toBe("BK0702+BK0703");
  });
  test("common names for places the city names in full", () => {
    expect(at("rats in jfk")?.id).toBe("QN8381");
  });
});

describe("a place no name matched is said, not dropped", () => {
  test("the name typed after in or near", () => {
    expect(unknownPlace("rats in narnia", parseQuestion("rats in narnia", places))).toBe("narnia");
    for (const q of ["rats in my area", "rats in 2024", "rats in astoria", "rats"])
      expect(unknownPlace(q, parseQuestion(q, places))).toBeUndefined();
  });
});
