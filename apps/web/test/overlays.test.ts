import { describe, expect, test } from "bun:test";
import { helpOn, streetAlone, withOverlay } from "../src/lib/overlays";

describe("withOverlay", () => {
  test("several overlays stay on together", () => {
    const a = withOverlay({ layers: ["rent", "boro"] }, "help");
    expect(a.layers).toEqual(["help", "boro"]);
    const b = withOverlay({ layers: a.layers! }, "subwaymap");
    expect(b.layers).toEqual(["help", "subwaymap", "boro"]);
    const c = withOverlay({ layers: b.layers! }, "asp");
    expect(c.layers).toEqual(["help", "subwaymap", "asp", "boro"]);
  });

  test("turning one off leaves the others alone", () => {
    expect(withOverlay({ layers: ["help", "subwaymap", "asp", "boro"] }, "subwaymap").layers).toEqual(["help", "asp", "boro"]);
  });

  test("the last overlay off over an empty map brings back rent", () => {
    expect(withOverlay({ layers: ["asp", "boro"] }, "asp").layers).toEqual(["rent", "boro"]);
  });

  test("over a chosen measure, an overlay draws on top and the measure stays", () => {
    const v = withOverlay({ layers: ["311x", "boro"] }, "asp");
    expect(v.layers).toEqual(["311x", "asp", "boro"]);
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

  test("an overlay over plain rent takes the stage and clears the rent-only settings", () => {
    const v = withOverlay({ layers: ["rent", "subwaymap", "boro"] }, "asp");
    expect(v.layers).toEqual(["subwaymap", "asp", "boro"]);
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
    expect(streetAlone(["subwaymap", "asp", "boro"])).toBe("street cleaning");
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

describe("withoutRetired", () => {
  test("an old link to the traffic cameras opens the rent map", async () => {
    const { withoutRetired } = await import("../src/lib/overlays");
    const { DEFAULT_SEARCH } = await import("@bludhaven/schema");
    expect(withoutRetired({ ...DEFAULT_SEARCH, layers: ["trafficcams", "boro"] }).layers).toEqual(["rent", "boro"]);
    expect(withoutRetired({ ...DEFAULT_SEARCH, layers: ["asp", "trafficcams", "boro"] }).layers).toEqual(["asp", "boro"]);
  });
});
