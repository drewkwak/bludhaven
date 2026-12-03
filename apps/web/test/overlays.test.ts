import { describe, expect, test } from "bun:test";
import { helpOn, streetAlone, withOverlay } from "../src/lib/overlays";

describe("withOverlay", () => {
  test("several overlays stay on together", () => {
    const a = withOverlay({ layers: ["rent", "boro"] }, "trafficcams");
    expect(a.layers).toEqual(["trafficcams", "boro"]);
    const b = withOverlay({ layers: a.layers! }, "subwaymap");
    expect(b.layers).toEqual(["trafficcams", "subwaymap", "boro"]);
    const c = withOverlay({ layers: b.layers! }, "asp");
    expect(c.layers).toEqual(["trafficcams", "subwaymap", "asp", "boro"]);
  });

  test("turning one off leaves the others alone", () => {
    expect(withOverlay({ layers: ["trafficcams", "subwaymap", "asp", "boro"] }, "subwaymap").layers).toEqual([
      "trafficcams",
      "asp",
      "boro",
    ]);
  });

  test("the last overlay off over an empty map brings back rent", () => {
    expect(withOverlay({ layers: ["trafficcams", "boro"] }, "trafficcams").layers).toEqual(["rent", "boro"]);
  });

  test("over a chosen measure, cameras draw on top and the measure stays", () => {
    const v = withOverlay({ layers: ["311x", "boro"] }, "trafficcams");
    expect(v.layers).toEqual(["311x", "trafficcams", "boro"]);
    expect("cat" in v).toBe(false);
  });

  test("the subway over plain rent takes the stage, so the subway map isn't read as a rent map", () => {
    const v = withOverlay({ layers: ["rent", "boro"] }, "subwaymap");
    expect(v.layers).toEqual(["subwaymap", "boro"]);
    expect(v.steps).toEqual([]);
  });

  test("the subway over a measure someone chose draws on top and keeps it", () => {
    expect(withOverlay({ layers: ["311x", "boro"] }, "subwaymap").layers).toEqual(["311x", "subwaymap", "boro"]);
  });

  test("cameras over plain rent take the stage and clear the rent-only settings", () => {
    const v = withOverlay({ layers: ["rent", "subwaymap", "boro"] }, "trafficcams");
    expect(v.layers).toEqual(["subwaymap", "trafficcams", "boro"]);
    expect(v.steps).toEqual([]);
  });

  test("Help takes the stage over plain rent, and turns off links that say restrooms", () => {
    expect(withOverlay({ layers: ["rent", "boro"] }, "help").layers).toEqual(["help", "boro"]);
    expect(withOverlay({ layers: ["restrooms", "boro"] }, "help").layers).toEqual(["rent", "boro"]);
    expect(helpOn(["restrooms", "boro"])).toBe(true);
    expect(helpOn(["rent", "boro"])).toBe(false);
  });
});

describe("streetAlone", () => {
  test("names the street overlays shown with no measure under them", () => {
    expect(streetAlone(["asp", "boro"])).toBe("street cleaning");
    expect(streetAlone(["restrooms", "boro"])).toBe("public restrooms");
    expect(streetAlone(["subwaymap", "trafficcams", "boro"])).toBe("live traffic cameras");
    expect(streetAlone(["asp", "restrooms", "boro"])).toBe("street cleaning + public restrooms");
    expect(streetAlone(["help", "boro"])).toBe("free help");
    // A station opened from search: the subway, not the rent the map would default to.
    expect(streetAlone(["subwaymap", "boro"])).toBe("subway lines and next trains");
  });
  test("a measure on the map, or nothing street-level, is not one", () => {
    expect(streetAlone(["rent", "asp", "boro"])).toBeUndefined();
    expect(streetAlone(["alpr", "restrooms", "boro"])).toBeUndefined();
    expect(streetAlone(["boro"])).toBeUndefined();
  });
});
