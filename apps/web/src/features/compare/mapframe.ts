// Framing for the compare map, kept apart from the tile reading so it is tested without the Worker.
import { worldX, worldY } from "../poster/geometry";

/** Haversine distance in meters. */
export function meters(a: [number, number], b: [number, number]) {
  const r = (d: number) => (d * Math.PI) / 180;
  const dl = r(b[1] - a[1]), dn = r(b[0] - a[0]);
  const h = Math.sin(dl / 2) ** 2 + Math.cos(r(a[1])) * Math.cos(r(b[1])) * Math.sin(dn / 2) ** 2;
  return 2 * 6371008 * Math.asin(Math.sqrt(h));
}

/**
 * The zoom and world-pixel center that fit every point in the band of a W×H view below the verdict
 * card. `top` is the share of the height the card covers: taller with three or more homes, where it
 * also ranks every pair. Pure, so it is tested.
 */
export function frameOf(pts: [number, number][], w: number, h: number, top = 0.45) {
  const xs = pts.map((p) => worldX(p[0], 0)), ys = pts.map((p) => worldY(p[1], 0));
  const dx = Math.max(...xs) - Math.min(...xs), dy = Math.max(...ys) - Math.min(...ys);
  // Room for a pin's label under the lowest pin, and a little air under the card.
  const band = h * Math.max(0.15, 1 - top - 0.16);
  const fit = Math.min(dx ? (w * 0.55) / dx : Infinity, dy ? band / dy : Infinity);
  const zoom = Math.min(15, Math.max(9, Number.isFinite(fit) ? Math.log2(fit) : 15));
  const k = 2 ** zoom;
  const cx = ((Math.min(...xs) + Math.max(...xs)) / 2) * k;
  const mid = h * (top + 0.04) + band / 2;
  const cy = ((Math.min(...ys) + Math.max(...ys)) / 2) * k + h / 2 - mid;
  return { zoom, x0: cx - w / 2, y0: cy - h / 2 };
}
