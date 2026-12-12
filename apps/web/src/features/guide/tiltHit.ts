// Projective mapping between screen coordinates and the Skyline's CSS-tilted plane (z = 0).
export interface Tilt { transform: string; w: number; h: number; d: number; ox: number; oy: number }

export function planeAt(t: Tilt, x: number, y: number, M: DOMMatrixReadOnly = new DOMMatrix(t.transform)): [number, number] | null {
  const cx = t.w / 2, cy = t.h / 2;
  const ax = t.ox * t.w - cx, ay = t.oy * t.h - cy;
  const X = x - cx, Y = y - cy;
  const a = t.d * M.m11 + X * M.m13, b = t.d * M.m21 + X * M.m23, e = X * (t.d - M.m43) - t.d * (M.m41 + ax);
  const c = t.d * M.m12 + Y * M.m13, f = t.d * M.m22 + Y * M.m23, g = Y * (t.d - M.m43) - t.d * (M.m42 + ay);
  const det = a * f - b * c;
  if (Math.abs(det) < 1e-9) return null;
  const u = (e * f - b * g) / det, v = (a * g - e * c) / det;
  if (t.d - (M.m13 * u + M.m23 * v + M.m43) <= 0) return null;
  return [u + ax, v + ay];
}

export function projector(t: Tilt, M: DOMMatrixReadOnly = new DOMMatrix(t.transform)) {
  const cx = t.w / 2, cy = t.h / 2, ox = t.ox * t.w, oy = t.oy * t.h;
  const s = Math.hypot(M.m11, M.m12, M.m13);
  return (dx: number, dy: number): [number, number, number] => {
    const u = dx + cx - ox, v = dy + cy - oy;
    const qx = M.m11 * u + M.m21 * v + M.m41 + ox;
    const qy = M.m12 * u + M.m22 * v + M.m42 + oy;
    const k = t.d / (t.d - (M.m13 * u + M.m23 * v + M.m43));
    return [cx + (qx - cx) * k, cy + (qy - cy) * k, s * k];
  };
}

export function screenAt(t: Tilt, dx: number, dy: number, M: DOMMatrixReadOnly = new DOMMatrix(t.transform)): [number, number] {
  const [x, y] = projector(t, M)(dx, dy);
  return [x, y];
}
