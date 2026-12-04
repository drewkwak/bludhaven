// The borough ground under a network's footprint: land, water and borough lines in the city frame
// (CITY_FRAME), drawn from the borough tiles the map already publishes. It needs nothing from the
// owners rebuild, so the footprint always has the city behind it; the tax-lot grey (files.city)
// goes on top when the owners set ships one. Pure: tiles in, markup out (ground.server.ts reads them).
import { svgPaint, type Scheme } from "@bludhaven/ui/tokens/ink";
import { CITY_FRAME, cityXY } from "@bludhaven/schema/owners";
import { TILE_PX } from "../poster/geometry";
import type { MvtLayer } from "../poster/mvt";


export interface GroundTile {
  x: number;
  y: number;
  layer: MvtLayer;
}

/** The frame's corners in lon/lat: west, south, east, north. */
export const GROUND_BOUNDS = (() => {
  const cos = Math.cos((40.7 * Math.PI) / 180);
  return [
    CITY_FRAME.west,
    CITY_FRAME.north - CITY_FRAME.h / CITY_FRAME.scale,
    CITY_FRAME.west + CITY_FRAME.w / (CITY_FRAME.scale * cos),
    CITY_FRAME.north,
  ] as const;
})();

const lonOf = (wx: number, z: number) => (wx / (TILE_PX * 2 ** z)) * 360 - 180;
const latOf = (wy: number, z: number) =>
  (Math.atan(Math.sinh(Math.PI * (1 - (2 * wy) / (TILE_PX * 2 ** z)))) * 180) / Math.PI;

/** Tile (x, y) at zoom z, a point in tile units, to the city frame. */
function frameXY(t: GroundTile, z: number, px: number, py: number) {
  const k = TILE_PX / t.layer.extent;
  return cityXY(lonOf(t.x * TILE_PX + px * k, z), latOf(t.y * TILE_PX + py * k, z));
}

/** One decimal: the frame is about 1,000 units across, so a tenth is finer than any screen shows it. */
const r1 = (n: number) => Math.round(n * 10) / 10;

/** `scheme`: the theme the reader picked; null draws a picture that follows the device. */
export function drawGround(tiles: GroundTile[], z: number, scheme: Scheme | null = null): string {
  const { P, style } = svgPaint(scheme);
  const defs: string[] = [];
  const uses: string[] = [];
  tiles.forEach((t, i) => {
    let d = "";
    for (const f of t.layer.features)
      for (const ring of f.rings) {
        if (ring.length < 6) continue;
        const pts: string[] = [];
        for (let j = 0; j < ring.length; j += 2) {
          const [x, y] = frameXY(t, z, ring[j]!, ring[j + 1]!);
          pts.push(`${r1(x)} ${r1(y)}`);
        }
        d += `M${pts.join("L")}Z`;
      }
    if (!d) return;
    // Each tile is clipped to its own square, so the tile buffer draws no seam or false coast.
    const [x0, y0] = frameXY(t, z, 0, 0),
      [x1, y1] = frameXY(t, z, t.layer.extent, t.layer.extent);
    defs.push(
      `<clipPath id="c${i}"><rect x="${r1(x0)}" y="${r1(y0)}" width="${r1(x1 - x0)}" height="${r1(y1 - y0)}"/></clipPath><path id="b${i}" d="${d}"/>`,
    );
    uses.push(`<use href="#b${i}" clip-path="url(#c${i})"/>`);
  });
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CITY_FRAME.w} ${CITY_FRAME.h}" width="${CITY_FRAME.w}" height="${CITY_FRAME.h}">${style}` +
    `<defs>${defs.join("")}</defs><rect width="${CITY_FRAME.w}" height="${CITY_FRAME.h}" fill="${P.water}"/>` +
    `<g fill="${P.land}">${uses.join("")}</g>` +
    `<g fill="none" stroke="${P.coast}" stroke-width="0.8" stroke-linejoin="round">${uses.join("")}</g></svg>`
  );
}
