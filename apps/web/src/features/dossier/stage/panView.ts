// The street map's pan and zoom, as plain numbers (PanMap.tsx draws it).

/** The drawing's width over its height (streetmap.server.ts draws 960 × 640, or twice that). */
const ASPECT = 1.5;
/** The wide picture covers twice the width and height, so it opens at twice the size. */
export const WIDE = 2;
const MAX_K = 8;

export interface View {
  x: number;
  y: number;
  k: number;
}

/** The picture's size when it just covers a w × h box. */
export function coverSize(w: number, h: number) {
  const cw = Math.max(w, h * ASPECT);
  return { cw, ch: cw / ASPECT };
}

/** A view kept inside the picture: never zoomed out past the box, never moved past an edge. */
export function clampView(v: View, w: number, h: number, minK = 1): View {
  const { cw, ch } = coverSize(w, h);
  const k = Math.min(MAX_K, Math.max(minK, v.k));
  const mx = Math.max(0, (cw * k - w) / 2),
    my = Math.max(0, (ch * k - h) / 2);
  return { k, x: Math.min(mx, Math.max(-mx, v.x)), y: Math.min(my, Math.max(-my, v.y)) };
}

/** Zoom by `by` about the point (px, py), in the box's own coordinates from its center. */
export function zoomAbout(v: View, by: number, px: number, py: number): View {
  const k = v.k * by;
  const f = k / v.k;
  return { k, x: px - (px - v.x) * f, y: py - (py - v.y) * f };
}

/** One press of + or − on the stage (the street map, the 3D view and the sun view alike). */
export const ZOOM_STEP = 1.4;
