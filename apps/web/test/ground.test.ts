import { describe, expect, test } from "bun:test";
import { CITY_FRAME, cityXY } from "@bludhaven/schema/owners";
import { drawGround, GROUND_BOUNDS } from "../src/features/owners/ground";
import { worldX, worldY } from "../src/features/poster/geometry";

const z = 10;
/** A tile whose one feature is a square ring around a point, in tile units. */
function tileAround(lon: number, lat: number) {
  const wx = worldX(lon, z),
    wy = worldY(lat, z);
  const x = Math.floor(wx / 512),
    y = Math.floor(wy / 512);
  const px = Math.round(((wx - x * 512) / 512) * 4096),
    py = Math.round(((wy - y * 512) / 512) * 4096);
  const ring = Int32Array.from([px - 1, py - 1, px + 1, py - 1, px + 1, py + 1, px - 1, py + 1]);
  return { x, y, layer: { extent: 4096, features: [{ id: "1", rings: [ring] }] } } as never;
}

describe("the borough ground", () => {
  test("covers the city frame", () => {
    const [w, s, e, n] = GROUND_BOUNDS;
    expect(cityXY(w, n)).toEqual([0, 0]);
    const [x, y] = cityXY(e, s);
    expect(x).toBeCloseTo(CITY_FRAME.w, 6);
    expect(y).toBeCloseTo(CITY_FRAME.h, 6);
  });

  test("puts a tile's land where the network's lots are drawn", () => {
    const at = [-73.9857, 40.7484] as const;
    const svg = drawGround([tileAround(...at)], z);
    const [cx, cy] = cityXY(...at);
    const first = /<path id="b0" d="M([\d.]+) ([\d.]+)/.exec(svg)!;
    // The ring's first corner is one of 4,096 tile units up and left of the point: well under a frame unit.
    expect(Math.abs(Number(first[1]) - cx)).toBeLessThan(0.5);
    expect(Math.abs(Number(first[2]) - cy)).toBeLessThan(0.5);
    expect(svg).toContain(`viewBox="0 0 ${CITY_FRAME.w} ${CITY_FRAME.h}"`);
    expect(svg).toContain('clip-path="url(#c0)"');
  });

  test("an empty tile draws no land", () => {
    expect(drawGround([], z)).not.toContain("<path");
  });
});
