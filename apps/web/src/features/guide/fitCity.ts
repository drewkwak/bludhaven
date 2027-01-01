// Where the tilted city sits on its stage: as big as it can be while no borough runs under the readout
// at the top, under the key at the bottom or past an edge. Pure, so the fit is tested at real sizes.

/** Points round the five boroughs' shores, longitude and latitude: what has to stay in view. */
export const SHORES: readonly (readonly [number, number])[] = [
  // Staten Island: Tottenville, the Arthur Kill, St. George, the Narrows, Great Kills.
  [-74.255, 40.505],
  [-74.245, 40.545],
  [-74.203, 40.63],
  [-74.14, 40.645],
  [-74.073, 40.647],
  [-74.053, 40.605],
  [-74.1, 40.535],
  [-74.18, 40.51],
  // Manhattan and the Bronx: the Battery, the Hudson, Riverdale, Wakefield, Pelham Bay, Throgs Neck.
  [-74.018, 40.703],
  [-74.009, 40.752],
  [-73.96, 40.823],
  [-73.934, 40.87],
  [-73.914, 40.915],
  [-73.86, 40.904],
  [-73.83, 40.888],
  [-73.78, 40.877],
  [-73.785, 40.845],
  [-73.795, 40.807],
  // Queens: Whitestone, Little Neck, Bellerose, Laurelton, Far Rockaway, Breezy Point.
  [-73.81, 40.796],
  [-73.77, 40.79],
  [-73.748, 40.777],
  [-73.702, 40.752],
  [-73.727, 40.722],
  [-73.728, 40.657],
  [-73.74, 40.595],
  [-73.85, 40.57],
  [-73.937, 40.543],
  // Brooklyn: Coney Island, Bay Ridge, Red Hook.
  [-73.94, 40.573],
  [-74.012, 40.572],
  [-74.042, 40.625],
  [-74.02, 40.672],
];

/** An offset on the plane, and how high above it: the ground when left out. */
export type Point = readonly [x: number, y: number, up?: number];

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface Fit {
  zoom: number;
  dx: number;
  dy: number;
}
export interface Scene {
  w: number;
  h: number;
  /** The scene's perspective distance and the plane's transform-origin, as tiltHit takes them. */
  d: number;
  ox: number;
  oy: number;
  tilt: number;
  spin: number;
}

/** Clear space kept between the shore and an edge or a panel, in CSS pixels. */
const GAP = 14;
const STEP = 0.02;
const RAD = Math.PI / 180;

/** Each point's place on the screen at a zoom with no shift, and how far one pixel of shift moves it. */
function project(s: Scene, points: readonly Point[], zoom: number) {
  const cos = Math.cos(s.spin * RAD) * zoom;
  const sin = Math.sin(s.spin * RAD) * zoom;
  const down = Math.cos(s.tilt * RAD);
  const near = Math.sin(s.tilt * RAD);
  const ax = (s.ox - 0.5) * s.w;
  const ay = (s.oy - 0.5) * s.h;
  return points.map(([x, y, up = 0]) => {
    const u = x - ax;
    const v = y - ay;
    const turned = u * sin + v * cos;
    const high = up * zoom;
    const k = s.d / (s.d - turned * near - high * down);
    return { x: s.w / 2 + (u * cos - v * sin + ax) * k, y: s.h / 2 + (turned * down - high * near + ay) * k, k };
  });
}

const inside = (x: number, y: number, b: Box) =>
  x > b.left - GAP && x < b.right + GAP && y > b.top - GAP && y < b.bottom + GAP;

/** The shifts to try, nearest the middle first. */
function shifts(reach: number): number[] {
  const out = [0];
  for (let n = 10; n <= reach; n += 10) out.push(n, -n);
  return out;
}

/**
 * The biggest zoom, up to `most`, at which every point is on the stage and clear of `covers`,
 * with the shift that gets it there; among those shifts, the one that centers the city best in the
 * space left. `points`: SHORES as offsets on the plane, and the top of anything tall. Undefined when nothing down to `least` fits.
 */
export function fitCity(
  s: Scene,
  points: readonly Point[],
  covers: readonly Box[],
  { most, least }: { most: number; least: number },
): Fit | undefined {
  const xs = shifts(s.w * 0.3);
  const ys = shifts(s.h * 0.35);
  for (let zoom = most; zoom >= least; zoom -= STEP) {
    const pts = project(s, points, zoom);
    const clear = (dx: number, dy: number) =>
      pts.every((p) => {
        const x = p.x + dx * p.k;
        const y = p.y + dy * p.k;
        return x > GAP && x < s.w - GAP && y > GAP && y < s.h - GAP && !covers.some((c) => inside(x, y, c));
      });
    const mid = (dx: number, dy: number) => {
      const x = pts.map((p) => p.x + dx * p.k);
      const y = pts.map((p) => p.y + dy * p.k);
      return Math.hypot((Math.min(...x) + Math.max(...x) - s.w) / 2, (Math.min(...y) + Math.max(...y) - s.h) / 2);
    };
    const found = xs.flatMap((dx) => ys.filter((dy) => clear(dx, dy)).map((dy) => ({ zoom, dx, dy })));
    if (found.length > 0) return found.reduce((a, b) => (mid(b.dx, b.dy) < mid(a.dx, a.dy) ? b : a));
  }
  return undefined;
}
