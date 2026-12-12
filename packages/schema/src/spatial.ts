// Shared 2D grid and delta-encoded ring primitives used by footprints, planned, asp, floodmap, and areas.

export interface GridSpec {
  /** Cell size along [x, y] (metres or degrees). */
  size: readonly [number, number];
  /** Grid origin [x0, y0] (defaults to [0, 0]). */
  origin?: readonly [number, number];
}

export function makeGrid({ size: [sx, sy], origin = [0, 0] }: GridSpec) {
  const [x0, y0] = origin;
  const cellOf = (x: number, y: number): [number, number] => [
    Math.floor((x - x0) / sx),
    Math.floor((y - y0) / sy),
  ];
  const key = (ix: number, iy: number) => `${ix}_${iy}`;
  const corner = (ix: number, iy: number): [number, number] => [x0 + ix * sx, y0 + iy * sy];
  const cellsIn = (minX: number, minY: number, maxX: number, maxY: number): [number, number][] => {
    const [ax, ay] = cellOf(minX, minY);
    const [bx, by] = cellOf(maxX, maxY);
    const out: [number, number][] = [];
    for (let ix = ax; ix <= bx; ix++) for (let iy = ay; iy <= by; iy++) out.push([ix, iy]);
    return out;
  };
  const keysIn = (minX: number, minY: number, maxX: number, maxY: number): string[] =>
    cellsIn(minX, minY, maxX, maxY).map(([ix, iy]) => key(ix, iy));
  return { cellOf, key, corner, cellsIn, keysIn };
}

/** Delta-encode a ring of 2D points relative to `corner` in integer steps of `step`. */
export function encodeDeltaRing(
  pts: readonly (readonly [number, number])[],
  corner: readonly [number, number],
  step: number,
  dropClosing = false,
): number[] {
  const q: [number, number][] = [];
  for (const [x, y] of pts) {
    const qx = Math.round((x - corner[0]) / step);
    const qy = Math.round((y - corner[1]) / step);
    const prev = q[q.length - 1];
    if (prev && prev[0] === qx && prev[1] === qy) continue;
    q.push([qx, qy]);
  }
  if (dropClosing) {
    while (q.length > 1 && q[q.length - 1]![0] === q[0]![0] && q[q.length - 1]![1] === q[0]![1]) q.pop();
  }
  const out: number[] = [];
  let px = 0,
    py = 0;
  for (const [x, y] of q) {
    out.push(x - px, y - py);
    px = x;
    py = y;
  }
  return out;
}

/** Decode a delta-encoded ring relative to `corner` with step size `step`. */
export function decodeDeltaRing(
  ring: readonly number[],
  corner: readonly [number, number],
  step: number,
): [number, number][] {
  const out: [number, number][] = [];
  let x = 0,
    y = 0;
  for (let i = 0; i + 1 < ring.length; i += 2) {
    x += ring[i]!;
    y += ring[i + 1]!;
    out.push([corner[0] + x * step, corner[1] + y * step]);
  }
  return out;
}
