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
  planEdge: string;
  planFace: string;
  planFloor: string;
  sunLost: string;
  marks: Marks;
}
/** The planned building's dash and the lost-sun hatch, CSS pixels (C6: hologram.planDash, hatchGap, hatchWidth). */
export interface Marks {
  dash: readonly number[];
  gap: number;
  width: number;
}
/** The sun view's layer (ADR 0023): the sun now, the lot's wall cells and which are lit, and what casts shadows. */
export interface SunLayer {
  sun: Sun;
  cells: readonly WallCell[];
  /** One value per cell: 1 in direct sun now, 2 in sun today but not once the planned buildings stand. */
  lit: Uint8Array;
  casters: readonly Prism[];
  /** The planned buildings standing in this layer (ADR 0025), or null to show the street as it is. */
  plans: readonly Prism[] | null;
}
export interface Camera {
  yaw: number;
  pitch: number;
  w: number;
  h: number;
  /** Zoom on the fitted view: 1 fits the lot's buildings to the stage (+/−, the wheel, a pinch). */
  zoom?: number;
}
/** Screen points the callouts hang from: the roof's middle, each lit floor, the base's front corner, and the nearest planned building's roof. */
export interface Anchors {
  roof: XY;
  floors: XY[];
  base: XY;
  plan: XY | null;
  /** The roof of the lot pointed at in the page's lists, where its name tag hangs. */
  mark: XY | null;
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Diagonal lines in the sun's tone, one tile per context: the sun a planned building would take. */
const hatches = new WeakMap<object, CanvasPattern | null>();
function hatchOf(ctx: Ctx, pal: Palette) {
  if (hatches.has(ctx)) return hatches.get(ctx)!;
  const g = pal.marks.gap;
  const tile = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(g, g) : Object.assign(document.createElement("canvas"), { width: g, height: g });
  const t = tile.getContext("2d") as Ctx | null;
  let pat: CanvasPattern | null = null;
  if (t) {
    t.strokeStyle = pal.sunLost;
    t.lineWidth = pal.marks.width;
    t.beginPath();
    for (const o of [-g, 0, g]) {
      t.moveTo(o, g);
      t.lineTo(o + g, 0);
    }
    t.stroke();
    pat = ctx.createPattern(tile, "repeat");
  }
  hatches.set(ctx, pat);
  return pat;
}

/** The camera's frame for a scene: pixels per metre, and the screen offset that centres the building. */
export function fit(scene: Scene, cam: Camera) {
  const cp = Math.cos(cam.pitch);
  // The framed disc of ground at any turn, and the height standing on it, fill most of the stage.
  const R = scene.frame ?? scene.view;
  const scale = Math.min(
    (0.92 * cam.w) / (2 * R),
    (0.86 * cam.h) / Math.max(1, (scene.frameTop ?? scene.top) * cp + 2 * R * Math.sin(cam.pitch)),
  );
  const k = scale * (cam.zoom ?? 1);
  return { scale: k, oy: ((scene.frameTop ?? scene.top) * cp * k) / 2 };
}

/**
 * A pitch that shows a low building's roof and a tower's height; a complex much wider than it is tall
 * is seen from higher up, so its layout reads instead of a wall of facades.
 */
export const pitchFor = (top: number, frame = 0) =>
  frame > 3 * top ? 0.8 : top > 60 ? 0.42 : top > 25 ? 0.52 : 0.6;

/** The camera's projection: scene metres to screen pixels and a depth (larger is farther), and which walls face the viewer. */
function projector(scene: Scene, cam: Camera) {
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
  return { P, faces };
}

/** What a point on the stage lands on: a planned building (its index in the page's list) or a building standing today. */
export type Hit = { k: "plan"; i: number } | { k: "bldg"; pi: number; bbl: string | null; target: boolean };

/** The planned buildings a frame draws: in the sun view only while they are switched on. */
const shownPlans = (scene: Scene, sun: SunLayer | null | undefined) =>
  (sun ? (sun.plans ?? []) : (scene.plans ?? [])).filter((p) => p.d <= scene.view * 1.4);

/** The screen outlines of a prism as drawn: its walls that face the viewer and its roof. */
function outlines(p: Prism, P: ReturnType<typeof projector>["P"], faces: ReturnType<typeof projector>["faces"], rise: number) {
  const z0 = p.z0 * rise,
    z1 = p.z1 * rise;
  const out: XY[][] = [];
  for (const r of p.rings) {
    for (let i = 0; i < r.length; i++) {
      const a = r[i]!,
        b = r[(i + 1) % r.length]!;
      if (faces(a, b)) out.push([P(a[0], a[1], z0), P(b[0], b[1], z0), P(b[0], b[1], z1), P(a[0], a[1], z1)].map((v) => [v[0], v[1]] as XY));
    }
  }
  out.push(p.rings[0]!.map((q) => P(q[0], q[1], z1)).map((v) => [v[0], v[1]] as XY));
  return out;
}

const within = (x: number, y: number, r: readonly XY[]) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i]!,
      b = r[j]!;
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
};

/**
 * What is under a screen point, as the frame was drawn: planned buildings first (they are drawn over
 * the street), then the building standing nearest the viewer.
 */
export function pick(scene: Scene, cam: Camera, rise: number, sun: SunLayer | null | undefined, x: number, y: number): Hit | null {
  const { P, faces } = projector(scene, cam);
  for (const p of shownPlans(scene, sun)) if (outlines(p, P, faces, rise).some((o) => within(x, y, o))) return { k: "plan", i: (p as { i?: number }).i ?? 0 };
  let best: Hit | null = null,
    bd = Infinity;
  scene.prisms.forEach((p, pi) => {
    const r = p.rings[0]!;
    let mx = 0,
      my = 0;
    for (const q of r) {
      mx += q[0];
      my += q[1];
    }
    const d = P(mx / r.length, my / r.length, ((p.z0 + p.z1) / 2) * rise)[2];
    if (d < bd && outlines(p, P, faces, rise).some((o) => within(x, y, o))) {
      bd = d;
      best = { k: "bldg", pi, bbl: p.bbl ?? null, target: p.target };
    }
  });
  return best;
}

export function draw(ctx: Ctx, scene: Scene, cam: Camera, pal: Palette, rise: number, sun?: SunLayer | null, hl?: Hit | null, mark?: string | null): Anchors {
  const { P, faces } = projector(scene, cam);
  const poly = (pts: readonly (readonly number[])[]) => {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0]!, p[1]!) : ctx.moveTo(p[0]!, p[1]!)));
    ctx.closePath();
  };

  // Generous: the loop may shift the frame down to keep a strip clear at the top.
  ctx.clearRect(-cam.w, -cam.h, cam.w * 3, cam.h * 3);
  ctx.lineJoin = "round";
  // Sunlit ground: a faint plate that fades at its rim, cut back to the water where a building's shadow falls.
  const byWall = new Map<string, number[]>();
  const lostHatch = sun?.plans?.length ? hatchOf(ctx, pal) : null;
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
    // The plate fades out toward its rim, so it reads as light on the ground and not as a disc behind
    // the buildings. The ground plane projects affinely, so a unit-circle gradient mapped onto the
    // plate fades evenly along the ellipse.
    const o = P(0, 0, 0),
      ex = P(R, 0, 0),
      ey = P(0, R, 0);
    const m = [ex[0] - o[0], ex[1] - o[1], ey[0] - o[0], ey[1] - o[1]] as const;
    if (Math.abs(m[0] * m[3] - m[1] * m[2]) > 1) {
      ctx.save();
      ctx.transform(m[0], m[1], m[2], m[3], o[0], o[1]);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, pal.sunGround);
      g.addColorStop(0.6, pal.sunGround);
      g.addColorStop(1, "transparent");
      ctx.fillStyle = g;
      ctx.fill();
      ctx.restore();
    } else {
      ctx.fillStyle = pal.sunGround;
      ctx.fill();
    }
    if (sun.sun.alt > 0.005) {
      const k = 1 / Math.tan(sun.sun.alt),
        sx = -Math.sin(sun.sun.az) * k,
        sy = -Math.cos(sun.sun.az) * k;
      const shadow = (p: Prism) => {
        const L = p.z1 * rise,
          r = p.rings[0]!;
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
      };
      // Ground the planned buildings would shade, hatched on the plate; today's shadows cover what is already dark.
      const hatch = sun.plans?.length ? hatchOf(ctx, pal) : null;
      if (hatch) {
        ctx.save();
        ctx.clip();
        ctx.globalAlpha = 0.45;
        ctx.fillStyle = hatch;
        for (const p of sun.plans!) shadow(p);
        ctx.restore();
      }
      ctx.fillStyle = pal.ghostFace;
      // Only shadows that can reach the plate.
      for (const p of sun.casters) if (p.d - p.z1 * rise * k <= R + 20) shadow(p);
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
      // A lot pointed at in the page's lists is drawn solid, like the building itself, without its floors.
      M = !p.target && !!mark && p.bbl === mark,
      T = p.target;
    ctx.globalAlpha = T || M ? 1 : fade(p.d);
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
      ctx.fillStyle = T || M ? pal.face : pal.ghostFace;
      ctx.fill();
      if (T && sun) {
        for (const i of byWall.get(key) ?? []) {
          const c = sun.cells[i]!;
          poly([P(c.a[0], c.a[1], c.z0 * rise), P(c.b[0], c.b[1], c.z0 * rise), P(c.b[0], c.b[1], c.z1 * rise), P(c.a[0], c.a[1], c.z1 * rise)]);
          ctx.fillStyle = sun.lit[i] === 2 && lostHatch ? lostHatch : pal.sunWall;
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
      ctx.strokeStyle = T || M ? pal.edge : pal.ghostEdge;
      ctx.lineWidth = T || M ? 1.1 : 0.7;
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
    ctx.fillStyle = T || M ? pal.roof : pal.ghostRoof;
    ctx.fill("evenodd");
    ctx.strokeStyle = T || M ? pal.edge : pal.ghostEdge;
    ctx.lineWidth = T || M ? 1.2 : 0.7;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Planned buildings (ADR 0025): see-through boxes with dashed edges, drawn over the street so they
  // never hide what stands today. In the sun view only while they are switched on.
  const plans = shownPlans(scene, sun);
  let planRoof: XY | null = null;
  for (const p of plans) {
    const r = p.rings[0]!,
      z1 = p.z1 * rise,
      n = (p as { stories?: number }).stories ?? 0;
    for (let i = 0; i < r.length; i++) {
      const a = r[i]!,
        b = r[(i + 1) % r.length]!;
      if (!faces(a, b)) continue;
      poly([P(a[0], a[1], 0), P(b[0], b[1], 0), P(b[0], b[1], z1), P(a[0], a[1], z1)]);
      ctx.fillStyle = pal.planFace;
      ctx.fill();
      ctx.strokeStyle = pal.planFloor;
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      for (let k = 1; k < n; k++) {
        const u = P(a[0], a[1], (z1 * k) / n),
          v = P(b[0], b[1], (z1 * k) / n);
        ctx.moveTo(u[0], u[1]);
        ctx.lineTo(v[0], v[1]);
      }
      ctx.stroke();
    }
    ctx.save();
    ctx.setLineDash(pal.marks.dash as number[]);
    ctx.strokeStyle = pal.planEdge;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    for (const q of r) {
      const u = P(q[0], q[1], 0),
        v = P(q[0], q[1], z1);
      ctx.moveTo(u[0], u[1]);
      ctx.lineTo(v[0], v[1]);
    }
    ctx.stroke();
    poly(r.map((q) => P(q[0], q[1], z1)));
    ctx.stroke();
    ctx.restore();
    if (!planRoof) {
      let mx = 0,
        my = 0;
      for (const q of r) {
        mx += q[0];
        my += q[1];
      }
      const v = P(mx / r.length, my / r.length, z1);
      planRoof = [v[0], v[1]];
    }
  }

  // The building under the pointer: its walls and roof traced bright, so it reads as clickable.
  const lit = hl?.k === "plan" ? plans.find((p) => (p as { i?: number }).i === hl.i) : hl?.k === "bldg" && !hl.target ? scene.prisms[hl.pi] : undefined;
  if (lit) {
    ctx.save();
    if (hl?.k === "plan") ctx.setLineDash(pal.marks.dash as number[]);
    ctx.strokeStyle = hl?.k === "plan" ? pal.planEdge : pal.edge;
    ctx.lineWidth = 1.6;
    for (const o of outlines(lit, P, faces, rise)) {
      poly(o);
      ctx.stroke();
    }
    ctx.restore();
  }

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
  const marked = mark ? scene.prisms.filter((p) => !p.target && p.bbl === mark) : [];
  let markRoof: XY | null = null;
  if (marked.length) {
    const m = marked.reduce((a, b) => (b.z1 > a.z1 ? b : a));
    const mr = m.rings[0]!;
    let ax = 0,
      ay = 0;
    for (const q of mr) {
      ax += q[0];
      ay += q[1];
    }
    markRoof = xy(P(ax / mr.length, ay / mr.length, m.z1 * rise));
  }
  return {
    roof: xy(P(mx, my, tall.z1 * rise)),
    floors: scene.lit.map((f) => xy(P(front[0], front[1], (f.floor - 0.5) * scene.floorM * rise))),
    base: xy(P(front[0], front[1], 0)),
    plan: planRoof,
    mark: markRoof,
  };
}
