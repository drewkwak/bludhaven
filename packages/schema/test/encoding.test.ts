import { describe, expect, test } from "bun:test";
import { binHex, cellOf, centerOf, encodingOf, encodingsFor, fadeOf, hexFeatures, parseSearch, radiusFor, ringOf, serializeSearch, uncertaintyOf } from "../src";

const base = { unit: "count", uncertainty: "poisson", hex: false, change: false, joined: false } as const;

describe("encodingOf", () => {
  test("events with hex bins fall into hexagons", () => {
    expect(encodingOf({ ...base, hex: true })).toBe("hex");
  });
  test("a count without hex bins stays on areas", () => {
    expect(encodingOf(base)).toBe("areas");
  });
  test("change in a count stays on areas, even with hex bins", () => {
    expect(encodingOf({ ...base, hex: true, change: true })).toBe("areas");
  });
  test("a survey estimate fades by its margin; its change does not", () => {
    const rent = { unit: "usd", uncertainty: "moe", hex: false, change: false, joined: false } as const;
    expect(encodingOf(rent)).toBe("fade");
    expect(encodingOf({ ...rent, change: true })).toBe("areas");
  });
  test("two measures over the same places share one two-variable color", () => {
    expect(encodingOf({ ...base, hex: true, joined: true })).toBe("bivariate");
  });
  test("a hand-picked mark wins only when the measure can take it", () => {
    expect(encodingOf({ ...base, hex: true, asked: "areas" })).toBe("areas");
    expect(encodingOf({ ...base, asked: "hex" })).toBe("areas");
    expect(encodingOf({ ...base, asked: "fade" })).toBe("areas");
  });
  test("areas is always allowed, and always last", () => {
    for (const hex of [true, false]) for (const joined of [true, false]) for (const change of [true, false])
      for (const uncertainty of ["moe", "poisson", "none"] as const) {
        const all = encodingsFor({ unit: "count", uncertainty, hex, change, joined });
        expect(all[all.length - 1]).toBe("areas");
      }
  });
  test("uncertainty falls back on the cube when a manifest has no MeasureMeta", () => {
    expect(uncertaintyOf("usd_month", true)).toBe("moe");
    expect(uncertaintyOf("count", false)).toBe("poisson");
    expect(uncertaintyOf("pct", false)).toBe("none");
  });
});

describe("fadeOf", () => {
  test("steps by the coefficient of variation", () => {
    // moe = 1.645 × se, so cv = moe / 1.645 / value.
    expect(fadeOf(2000, 2000 * 0.05 * 1.645)).toBe(0);
    expect(fadeOf(2000, 2000 * 0.15 * 1.645)).toBe(1);
    expect(fadeOf(2000, 2000 * 0.25 * 1.645)).toBe(2);
    expect(fadeOf(2000, 2000 * 0.5 * 1.645)).toBe(3);
  });
  test("no margin or no value draws at full strength", () => {
    expect(fadeOf(null, 100)).toBe(0);
    expect(fadeOf(1500, null)).toBe(0);
    expect(fadeOf(0, 10)).toBe(0);
  });
});

describe("hex grid", () => {
  const R = radiusFor(250);
  test("a cell's centre falls in that cell", () => {
    for (const [lon, lat] of [[-73.99, 40.73], [-74.15, 40.58], [-73.75, 40.75], [-73.9, 40.88]] as const) {
      const [q, r] = cellOf(lon, lat, R);
      const [cx, cy] = centerOf(q, r, R);
      expect(cellOf(cx, cy, R)).toEqual([q, r]);
    }
  });
  test("a point is nearer its own centre than any neighbour's", () => {
    const [q, r] = cellOf(-73.9871, 40.7484, R);
    const d = (a: [number, number]) => Math.hypot(a[0] + 73.9871, (a[1] - 40.7484) / Math.cos((40.7 * Math.PI) / 180));
    const own = d(centerOf(q, r, R));
    for (const [dq, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]])
      expect(own).toBeLessThanOrEqual(d(centerOf(q + dq!, r + dr!, R)));
  });
  test("cells are about the asked width on the ground", () => {
    const [q0, r0] = cellOf(-73.95, 40.7, R);
    const ring = ringOf(q0, r0, R);
    // Two opposite vertices are 2R apart; flat-to-flat is √3 R. In ground metres at NYC's latitude:
    const dx = (ring[0]![0] - ring[3]![0]) * 111_320 * Math.cos((40.7 * Math.PI) / 180);
    const dy = (ring[0]![1] - ring[3]![1]) * 110_574;
    expect(Math.hypot(dx, dy) * (Math.sqrt(3) / 2)).toBeGreaterThan(235);
    expect(Math.hypot(dx, dy) * (Math.sqrt(3) / 2)).toBeLessThan(265);
  });
  test("binHex sums counts per cell and period, and hexFeatures reads them back", () => {
    const f = binHex([[-73.99, 40.73, 3, 0], [-73.99001, 40.73001, 2, 1], [-73.9, 40.85, 4, 1], [-73.9, 40.85, 0, 0]], 250, ["2024", "2025"]);
    expect(f.cells.length).toBe(4);
    expect(f.n.reduce((a, b) => a + b, 0)).toBe(9);
    const all = hexFeatures(f, "all");
    expect(all.features.map((x) => x.properties.v).sort((a, b) => a - b)).toEqual([4, 5]);
    const y2025 = hexFeatures(f, [1]);
    expect(y2025.features.map((x) => x.properties.v).sort((a, b) => a - b)).toEqual([2, 4]);
  });
});

describe("enc in the URL", () => {
  test("round-trips, and a bad value falls back to automatic", () => {
    expect(parseSearch({ enc: "areas" }).enc).toBe("areas");
    expect(serializeSearch(parseSearch({ enc: "hex" })).enc).toBe("hex");
    expect(parseSearch({ enc: "glow" }).enc).toBeUndefined();
    expect(serializeSearch(parseSearch({})).enc).toBeUndefined();
  });
});
