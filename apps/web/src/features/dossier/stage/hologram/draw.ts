// Draws the scene as a hidden-line survey model on a 2D canvas (ADR 0022): orthographic, painter's
// order, back faces culled. Neighbors are dim line on faces of the stage's own tone; the lot's
// building is near-white line with its floors drawn, and floors with an open violation tinted.
// Runs in the worker on an OffscreenCanvas, or on the main thread where there is none.
import type { Prism, Scene, XY } from "./scene";
import type { Sun, WallCell } from "./sun";

export interface Palette {
  face: string;
  roof: string;
  edge: string;
  floor: string;
  ghostFace: string;
  ghostRoof: string;
  ghostEdge: string;
  openC: string;
  openOther: string;
  sunWall: string;
  sunGround: string;
}
/** The sun view's layer (ADR 0023): the sun now, the lot's wall cells and which are lit, and what casts shadows. */
export interface SunLayer {
  sun: Sun;
  cells: readonly WallCell[];
  /** One flag per cell: in direct sun now. */
  lit: Uint8Array;
  casters: readonly Prism[];
}
export interface Camera {
  yaw: number;
  pitch: number;
  w: number;
  h: number;
}
/** Screen points the callouts hang from: the roof's middle, each lit floor, and the base's front corner. */
export interface Anchors {
  roof: XY;
  floors: XY[];
  base: XY;
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** The camera's frame for a scene: pixels per metre, and the screen offset that centres the building. */
export function fit(scene: Scene, cam: Camera) {
  const cp = Math.cos(cam.pitch);
  const scale = Math.min(
    cam.w / (2 * scene.view),
    (0.62 * cam.h) / Math.max(1, scene.top * cp + scene.view * 0.35 * Math.sin(cam.pitch)),
  );
  return { scale, oy: (scene.top * cp * scale) / 2 };
}

/** A pitch that shows a low building's roof and a tower's height. */
export const pitchFor = (top: number) => (top > 60 ? 0.42 : top > 25 ? 0.52 : 0.6);

export function draw(ctx: Ctx, scene: Scene, cam: Camera, pal: Palette, rise: number, sun?: SunLayer | null): Anchors {
  const { scale, oy } = fit(scene, cam);
  const c = Math.cos(cam.yaw),
    s = Math.sin(cam.yaw),
    cp = Math.cos(cam.pitch),
    sp = Math.sin(cam.pitch);
  const P = (x: number, y: number, z: number): [number, number, number] => {
    const xr = x * c - y * s,
      yr = x * s + y * c;
    return [cam.w / 2 + xr * scale, cam.h / 2 + oy - (z * cp + yr * sp) * scale, yr * cp - z * sp];
  };
  // A wall faces the viewer when its outward normal points toward -y' (rings run counter-clockwise outside).
  const faces = (a: XY, b: XY) => (b[1] - a[1]) * s - (b[0] - a[0]) * c < 0;
  const poly = (pts: readonly (readonly number[])[]) => {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0]!, p[1]!) : ctx.moveTo(p[0]!, p[1]!)));
    ctx.closePath();
  };

  ctx.clearRect(0, 0, cam.w, cam.h);
  ctx.lineJoin = "round";
  // Sunlit ground: a faint plate, cut back to the water where a building's shadow falls.
  const byWall = new Map<string, number[]>();
  if (sun) {
    sun.cells.forEach((c, i) => {
      if (sun.lit[i]) (byWall.get(c.wall) ?? byWall.set(c.wall, []).get(c.wall)!).push(i);
    });
    const R = scene.view * 1.15;
    ctx.beginPath();
    for (let i = 0; i <= 72; i++) {
      const a = (i / 72) * Math.PI * 2,
        q = P(Math.cos(a) * R, Math.sin(a) * R, 0);
      if (i) ctx.lineTo(q[0], q[1]);
      else ctx.moveTo(q[0], q[1]);
    }
    ctx.closePath();
    ctx.fillStyle = pal.sunGround;
    ctx.fill();
    if (sun.sun.alt > 0.005) {
      const k = 1 / Math.tan(sun.sun.alt),
        sx = -Math.sin(sun.sun.az) * k,
        sy = -Math.cos(sun.sun.az) * k;
      ctx.fillStyle = pal.ghostFace;
      for (const p of sun.casters) {
        const L = p.z1 * rise,
          r = p.rings[0]!;
        // Only shadows that can reach the plate.
        if (p.d - L * k > R + 20) continue;
        const t = (q: XY) => P(q[0] + sx * L, q[1] + sy * L, 0);
        poly(r.map((q) => P(q[0], q[1], 0)));
        ctx.fill();
        poly(r.map(t));
        ctx.fill();
        for (let i = 0; i < r.length; i++) {
          const a = r[i]!,
            b = r[(i + 1) % r.length]!;
          poly([P(a[0], a[1], 0), P(b[0], b[1], 0), t(b), t(a)]);
          ctx.fill();
        }
      }
    }
  }

  // Back to front by each prism's middle.
  const order = scene.prisms
    .map((p, pi) => {
      const r = p.rings[0]!;
      let x = 0,
        y = 0;
      for (const q of r) {
        x += q[0];
        y += q[1];
      }
      return { p, pi, d: P(x / r.length, y / r.length, ((p.z0 + p.z1) / 2) * rise)[2] };
    })
    .sort((a, b) => b.d - a.d);

  const fade = (d: number) => Math.max(0.2, 1 - d / (scene.view * 1.4));
  for (const { p, pi } of order) {
    const z0 = p.z0 * rise,
      z1 = p.z1 * rise,
      T = p.target;
    ctx.globalAlpha = T ? 1 : fade(p.d);
    const walls: { d: number; a: XY; b: XY; key: string }[] = [];
    p.rings.forEach((r, ri) => {
      for (let i = 0; i < r.length; i++) {
        const a = r[i]!,
          b = r[(i + 1) % r.length]!;
        if (faces(a, b)) walls.push({ d: (P(a[0], a[1], z0)[2] + P(b[0], b[1], z0)[2]) / 2, a, b, key: `${pi}:${ri}:${i}` });
      }
    });
    walls.sort((x, y) => y.d - x.d);
    for (const { a, b, key } of walls) {
      poly([P(a[0], a[1], z0), P(b[0], b[1], z0), P(b[0], b[1], z1), P(a[0], a[1], z1)]);
      ctx.fillStyle = T ? pal.face : pal.ghostFace;
      ctx.fill();
      if (T && sun) {
        ctx.fillStyle = pal.sunWall;
        for (const i of byWall.get(key) ?? []) {
          const c = sun.cells[i]!;
          poly([P(c.a[0], c.a[1], c.z0 * rise), P(c.b[0], c.b[1], c.z0 * rise), P(c.b[0], c.b[1], c.z1 * rise), P(c.a[0], c.a[1], c.z1 * rise)]);
          ctx.fill();
        }
      }
      if (T) {
        for (const f of sun ? [] : scene.lit) {
          const f0 = (f.floor - 1) * scene.floorM * rise,
            f1 = Math.min(z1, f0 + scene.floorM * rise);
          poly([P(a[0], a[1], f0), P(b[0], b[1], f0), P(b[0], b[1], f1), P(a[0], a[1], f1)]);
          ctx.fillStyle = f.worst === "C" ? pal.openC : pal.openOther;
          ctx.fill();
        }
        ctx.strokeStyle = pal.floor;
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        for (let k = 1; k < scene.floors; k++) {
          const z = k * scene.floorM * rise;
          if (z >= z1) break;
          const u = P(a[0], a[1], z),
            v = P(b[0], b[1], z);
          ctx.moveTo(u[0], u[1]);
          ctx.lineTo(v[0], v[1]);
        }
        ctx.stroke();
      }
      poly([P(a[0], a[1], z0), P(b[0], b[1], z0), P(b[0], b[1], z1), P(a[0], a[1], z1)]);
      ctx.strokeStyle = T ? pal.edge : pal.ghostEdge;
      ctx.lineWidth = T ? 1.1 : 0.7;
      ctx.stroke();
    }
    ctx.beginPath();
    for (const r of p.rings)
      r.forEach((q, i) => {
        const v = P(q[0], q[1], z1);
        if (i) ctx.lineTo(v[0], v[1]);
        else ctx.moveTo(v[0], v[1]);
      });
    ctx.closePath();
    ctx.fillStyle = T ? pal.roof : pal.ghostRoof;
    ctx.fill("evenodd");
    ctx.strokeStyle = T ? pal.edge : pal.ghostEdge;
    ctx.lineWidth = T ? 1.2 : 0.7;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Anchors on the tallest of the lot's buildings.
  const tall = scene.prisms.filter((p) => p.target).reduce((a, b) => (b.z1 > a.z1 ? b : a));
  const r = tall.rings[0]!;
  let mx = 0,
    my = 0;
  for (const q of r) {
    mx += q[0];
    my += q[1];
  }
  mx /= r.length;
  my /= r.length;
  let front = r[0]!,
    fd = Infinity;
  for (const q of r) {
    const d = P(q[0], q[1], 0)[2];
    if (d < fd) {
      fd = d;
      front = q;
    }
  }
  const xy = (v: number[]): XY => [v[0]!, v[1]!];
  return {
    roof: xy(P(mx, my, tall.z1 * rise)),
    floors: scene.lit.map((f) => xy(P(front[0], front[1], (f.floor - 0.5) * scene.floorM * rise))),
    base: xy(P(front[0], front[1], 0)),
  };
}
