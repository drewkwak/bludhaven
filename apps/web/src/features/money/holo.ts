// Draws the donate page's hologram on a 2D canvas: a perspective camera circling the statue, a faint
// grid for the water, and her points drifting in to make her on first view. Lines are added on top of
// each other ("lighter"), so dense parts glow. Pure: the stage hands it a context, the scene, the
// camera and the time.
import type { Segs } from "./liberty";

export interface HoloScene {
  statue: Float32Array;
  base: Float32Array;
  points: Float32Array;
  /** Where each point starts, before it drifts into place. */
  from: Float32Array;
  grid: Float32Array;
}
export interface HoloCam {
  w: number;
  h: number;
  /** Where the camera stands around her, radians from east. */
  yaw: number;
  /** Radians above level. */
  pitch: number;
}
export interface HoloInk {
  /** The statue's color as "r,g,b". */
  lit: string;
  /** The grid's. */
  dim: string;
}

/** The camera's aim and distance, metres: her middle, from the pedestal's top to the torch. */
const TARGET = [0, 0, 69] as const;
const DIST = 300;

/** Seconds the points take to drift in, and the lines to come up after them. */
export const ASSEMBLE_S = 2.2;

/** A small deterministic random sequence, so every visit starts from the same cloud. */
function rand(seed: number) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

export function holoScene(statue: Segs, base: Segs, points: number[]): HoloScene {
  const r = rand(7);
  const from = new Float32Array(points.length);
  for (let i = 0; i < points.length; i += 3) {
    // A wide, low cloud over the water, gathering into her.
    const a = r() * Math.PI * 2,
      d = 40 + r() * 260;
    from[i] = Math.cos(a) * d;
    from[i + 1] = Math.sin(a) * d;
    from[i + 2] = r() * 30;
  }
  const g: number[] = [];
  // The water: lines every 40 m in a square around her island.
  for (let k = -800; k <= 800; k += 40) g.push(k, -800, 0, k, 800, 0, -800, k, 0, 800, k, 0);
  return {
    statue: new Float32Array(statue),
    base: new Float32Array(base),
    points: new Float32Array(points),
    from,
    grid: new Float32Array(g),
  };
}

/** World to screen: [x, y, depth], depth below the near plane is behind the camera. */
function projector(cam: HoloCam) {
  const cp = Math.cos(cam.pitch),
    sp = Math.sin(cam.pitch);
  const ex = TARGET[0] + Math.cos(cam.yaw) * cp * DIST,
    ey = TARGET[1] + Math.sin(cam.yaw) * cp * DIST,
    ez = TARGET[2] + sp * DIST;
  // Forward, right and up of the camera.
  let fx = TARGET[0] - ex,
    fy = TARGET[1] - ey,
    fz = TARGET[2] - ez;
  const fl = Math.hypot(fx, fy, fz);
  fx /= fl;
  fy /= fl;
  fz /= fl;
  let rx = fy,
    ry = -fx;
  const rl = Math.hypot(rx, ry);
  rx /= rl;
  ry /= rl;
  const ux = ry * fz,
    uy = -rx * fz,
    uz = rx * fy - ry * fx;
  // Fits her, from the pedestal's top to the torch, to most of the stage's height, whatever its shape.
  const f = Math.min(cam.h * 5, cam.w * 5.6);
  const cx = cam.w / 2,
    cy = cam.h * 0.5;
  return (x: number, y: number, z: number, o: number[], at: number) => {
    const dx = x - ex,
      dy = y - ey,
      dz = z - ez;
    const d = dx * fx + dy * fy + dz * fz;
    o[at] = cx + ((dx * rx + dy * ry) / d) * f;
    o[at + 1] = cy - ((dx * ux + dy * uy + dz * uz) / d) * f;
    o[at + 2] = d;
  };
}

/** The near plane, metres in front of the camera. */
const NEAR = 5;

const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

type Ctx = CanvasRenderingContext2D;

function lines(ctx: Ctx, P: ReturnType<typeof projector>, s: Float32Array) {
  const a = [0, 0, 0],
    b = [0, 0, 0];
  ctx.beginPath();
  for (let i = 0; i < s.length; i += 6) {
    P(s[i]!, s[i + 1]!, s[i + 2]!, a, 0);
    P(s[i + 3]!, s[i + 4]!, s[i + 5]!, b, 0);
    if (a[2]! < NEAR && b[2]! < NEAR) continue;
    // A line that runs behind the camera is cut where it crosses the near plane.
    if (a[2]! < NEAR || b[2]! < NEAR) {
      const k = (NEAR - a[2]!) / (b[2]! - a[2]!);
      const q = a[2]! < NEAR ? a : b;
      P(
        s[i]! + (s[i + 3]! - s[i]!) * k,
        s[i + 1]! + (s[i + 4]! - s[i + 1]!) * k,
        s[i + 2]! + (s[i + 5]! - s[i + 2]!) * k,
        q,
        0,
      );
    }
    ctx.moveTo(a[0]!, a[1]!);
    ctx.lineTo(b[0]!, b[1]!);
  }
  ctx.stroke();
}

/** One frame at `t` seconds since she arrived (Infinity draws her finished, for reduced motion). */
export function drawHolo(ctx: Ctx, sc: HoloScene, cam: HoloCam, ink: HoloInk, t: number) {
  const P = projector(cam);
  ctx.clearRect(0, 0, cam.w, cam.h);
  ctx.globalCompositeOperation = "source-over";
  ctx.lineCap = "round";
  ctx.lineWidth = 1;

  // The water's grid, fading out toward the horizon.
  const fade = ctx.createLinearGradient(0, cam.h * 0.5, 0, cam.h);
  fade.addColorStop(0, `rgba(${ink.dim},0)`);
  fade.addColorStop(1, `rgba(${ink.dim},0.22)`);
  ctx.strokeStyle = fade;
  lines(ctx, P, sc.grid);

  ctx.globalCompositeOperation = "lighter";
  // Her lines come up behind the drifting points.
  const done = ease((t - ASSEMBLE_S * 0.55) / (ASSEMBLE_S * 0.6));
  if (done > 0) {
    // The pedestal fades out downward, so she stands on it without it taking the stage.
    const o = [0, 0, 0, 0, 0, 0];
    P(0, 0, 47, o, 0);
    P(0, 0, 15, o, 3);
    const fall = ctx.createLinearGradient(0, o[1]!, 0, o[4]!);
    fall.addColorStop(0, `rgba(${ink.lit},${0.18 * done})`);
    fall.addColorStop(1, `rgba(${ink.lit},0)`);
    ctx.strokeStyle = fall;
    lines(ctx, P, sc.base);
    ctx.strokeStyle = `rgba(${ink.lit},${0.4 * done})`;
    lines(ctx, P, sc.statue);
  }

  // The points: drifting in, then fading as her lines take over.
  const fadeOut = 1 - ease((t - ASSEMBLE_S) / 1.2);
  if (fadeOut <= 0) return void (ctx.globalCompositeOperation = "source-over");
  const pts = sc.points,
    from = sc.from,
    o = [0, 0, 0];
  ctx.fillStyle = `rgba(${ink.lit},${0.8 * fadeOut})`;
  for (let i = 0; i < pts.length; i += 3) {
    // Lower points arrive first, so she builds from the ground up.
    const k = ease((t - ((pts[i + 2]! - 47) / 46) * 0.9) / (ASSEMBLE_S - 0.9));
    P(
      from[i]! + (pts[i]! - from[i]!) * k,
      from[i + 1]! + (pts[i + 1]! - from[i + 1]!) * k,
      from[i + 2]! + (pts[i + 2]! - from[i + 2]!) * k,
      o,
      0,
    );
    if (o[2]! < NEAR) continue;
    ctx.fillRect(o[0]! - 0.6, o[1]! - 0.6, 1.2, 1.2);
  }
  ctx.globalCompositeOperation = "source-over";
}
