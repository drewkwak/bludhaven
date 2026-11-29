// Framing for the compare map, kept apart from the tile reading so it is tested without the Worker.
import { worldX, worldY } from "../poster/geometry";

/** Haversine distance in meters. */
export function meters(a: [number, number], b: [number, number]) {
  const r = (d: number) => (d * Math.PI) / 180;
  const dl = r(b[1] - a[1]),
    dn = r(b[0] - a[0]);
  const h =
    Math.sin(dl / 2) ** 2 +
    Math.cos(r(a[1])) * Math.cos(r(b[1])) * Math.sin(dn / 2) ** 2;
  return 2 * 6371008 * Math.asin(Math.sqrt(h));
}

/**
 * The zoom and world-pixel center that fit every point inside the middle of a W×H view, leaving
 * room at the top for the verdict card. Pure, so it is tested.
 */
export function frameOf(pts: [number, number][], w: number, h: number) {
  const xs = pts.map((p) => worldX(p[0], 0)),
    ys = pts.map((p) => worldY(p[1], 0));
  const dx = Math.max(...xs) - Math.min(...xs),
    dy = Math.max(...ys) - Math.min(...ys);
  const fit = Math.min(
    dx ? (w * 0.55) / dx : Infinity,
    dy ? (h * 0.36) / dy : Infinity,
  );
  const zoom = Math.min(
    15,
    Math.max(11, Number.isFinite(fit) ? Math.log2(fit) : 15),
  );
  const k = 2 ** zoom;
  const cx = ((Math.min(...xs) + Math.max(...xs)) / 2) * k;
  // The pins sit a little below the middle: the verdict card covers the top of the map.
  const cy = ((Math.min(...ys) + Math.max(...ys)) / 2) * k - h * 0.14;
  return { zoom, x0: cx - w / 2, y0: cy - h / 2 };
}
