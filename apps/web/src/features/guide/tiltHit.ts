// From a pointer on the screen to a point on the Skyline's tilted plane. The plane is turned with a
// CSS transform under the scene's perspective, so a canvas drawn on it can't hit-test by itself.
// For points on the plane (z = 0) the mapping is projective, so one 2x2 solve inverts it exactly.

export interface Tilt {
  /** The plane's transform (tiltOf), as a CSS string. */
  transform: string;
  /** The scene's size: the plane fills it. */
  w: number;
  h: number;
  /** The scene's perspective distance, in CSS pixels. */
  d: number;
  /** The plane's transform-origin, as fractions of its size. */
  ox: number;
  oy: number;
}

/**
 * The plane point under a pointer, as an offset from the plane's center (the same dx, dy that
 * offsetOf places marks at), or null when the pointer is past the horizon.
 */
export function planeAt(
  t: Tilt,
  x: number,
  y: number,
  M: DOMMatrixReadOnly = new DOMMatrix(t.transform),
): [number, number] | null {
  const cx = t.w / 2,
    cy = t.h / 2;
  const ax = t.ox * t.w - cx,
    ay = t.oy * t.h - cy;
  const X = x - cx,
    Y = y - cy;
  // X (d - qz) = d (qx + ax), with q = M (u, v, 0, 1): two equations, linear in u and v.
  const a = t.d * M.m11 + X * M.m13,
    b = t.d * M.m21 + X * M.m23,
    e = X * (t.d - M.m43) - t.d * (M.m41 + ax);
  const c = t.d * M.m12 + Y * M.m13,
    f = t.d * M.m22 + Y * M.m23,
    g = Y * (t.d - M.m43) - t.d * (M.m42 + ay);
  const det = a * f - b * c;
  if (Math.abs(det) < 1e-9) return null;
  const u = (e * f - b * g) / det,
    v = (a * g - e * c) / det;
  // Behind the eye: the line of sight meets the plane behind the viewer.
  if (t.d - (M.m13 * u + M.m23 * v + M.m43) <= 0) return null;
  return [u + t.ox * t.w - cx, v + t.oy * t.h - cy];
}

/** The forward mapping, for tests: a plane offset to the screen. */
export function screenAt(
  t: Tilt,
  dx: number,
  dy: number,
  M: DOMMatrixReadOnly = new DOMMatrix(t.transform),
): [number, number] {
  const cx = t.w / 2,
    cy = t.h / 2;
  const u = dx + cx - t.ox * t.w,
    v = dy + cy - t.oy * t.h;
  const qx = M.m11 * u + M.m21 * v + M.m41 + t.ox * t.w;
  const qy = M.m12 * u + M.m22 * v + M.m42 + t.oy * t.h;
  const qz = M.m13 * u + M.m23 * v + M.m43;
  const k = t.d / (t.d - qz);
  return [cx + (qx - cx) * k, cy + (qy - cy) * k];
}

/**
 * The forward mapping for many points at once, with the scale at each one: how many screen pixels
 * one plane pixel covers there (perspective makes the near side bigger). Drawing the marks flat on
 * the screen this way keeps them sharp at any zoom, where a canvas on the tilted plane would be
 * resampled by the browser.
 */
export function projector(t: Tilt, M: DOMMatrixReadOnly = new DOMMatrix(t.transform)) {
  const cx = t.w / 2,
    cy = t.h / 2,
    ox = t.ox * t.w,
    oy = t.oy * t.h;
  const s = Math.hypot(M.m11, M.m12, M.m13);
  return (dx: number, dy: number): [number, number, number] => {
    const u = dx + cx - ox,
      v = dy + cy - oy;
    const qx = M.m11 * u + M.m21 * v + M.m41 + ox;
    const qy = M.m12 * u + M.m22 * v + M.m42 + oy;
    const qz = M.m13 * u + M.m23 * v + M.m43;
    const k = t.d / (t.d - qz);
    return [cx + (qx - cx) * k, cy + (qy - cy) * k, s * k];
  };
}
