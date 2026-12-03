// Draws the donate page's hologram on a 2D canvas: a perspective camera on the statue, Lower
// Manhattan behind her, a faint grid for the harbor, and the statue's points drifting in to make her
// on first view. Lines are added on top of each other ("lighter"), so dense parts glow. Pure: the
// stage hands it a context, the scene, the camera and the time.
import type { Segs } from "./liberty";

export interface HoloScene {
  statue: Float32Array;
  base: Float32Array;
  points: Float32Array;
  /** Where each point starts, before it drifts into place. */
  from: Float32Array;
  towers: Float32Array;
  grid: Float32Array;
}
export interface HoloCam {
  w: number;
  h: number;
  /** Radians around the statue; 0 looks from the south-west, toward Manhattan. */
  yaw: number;
  /** The way the skyline lies from the statue, radians from east, so the camera looks across her at it. */
  toward?: number;
  /** Radians above the water. */
  pitch: number;
}
export interface HoloInk {
  /** The statue's color as "r,g,b". */
  lit: string;
  /** The city behind her. */
  dim: string;
}

/** The camera's aim and distance, metres. */
const TARGET = [0, 0, 50] as const;
const DIST = 300;
/** The way Manhattan lies from the statue (east-north-east), as an angle from east. */
const TOWARD = Math.atan2(2087, 2744);

/** Seconds the points take to drift in, and the lines to come up after them. */
export const ASSEMBLE_S = 2.2;

/** A small deterministic random sequence, so every visit starts from the same cloud. */
function rand(seed: number) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

export function holoScene(statue: Segs, base: Segs, points: number[], towers: Segs): HoloScene {
  const r = rand(7);
  const from = new Float32Array(points.length);
  for (let i = 0; i < points.length; i += 3) {
    // A wide, low cloud over the water, as if the city's points were gathering into her.
    const a = r() * Math.PI * 2,
      d = 60 + r() * 520;
    from[i] = Math.cos(a) * d;
    from[i + 1] = Math.sin(a) * d;
    from[i + 2] = r() * 30;
  }
  const g: number[] = [];
  // The harbor: lines every 120 m out to the far shore, both ways.
  for (let k = -3000; k <= 4200; k += 120) g.push(k, -1500, 0, k, 4000, 0, -3000, k, 0, 4200, k, 0);
  return {
    statue: new Float32Array(statue),
    base: new Float32Array(base),
    points: new Float32Array(points),
    from,
    towers: new Float32Array(towers),
    grid: new Float32Array(g),
  };
}

/** World to screen: [x, y, depth], depth below 1 is behind the camera. */
function projector(cam: HoloCam) {
  const yaw = (cam.toward ?? TOWARD) + Math.PI + cam.yaw;
  const cp = Math.cos(cam.pitch),
    sp = Math.sin(cam.pitch);
  const ex = TARGET[0] + Math.cos(yaw) * cp * DIST,
    ey = TARGET[1] + Math.sin(yaw) * cp * DIST,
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
  // Fits the statue's 93 m to most of the stage's height, whatever its shape.
  const f = Math.min(cam.h * 2.3, cam.w * 3);
  const cx = cam.w / 2,
    cy = cam.h * 0.47;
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

function lines(ctx: Ctx, P: ReturnType<typeof projector>, s: Float32Array, minZ = -Infinity, maxZ = Infinity) {
  const a = [0, 0, 0],
    b = [0, 0, 0];
  ctx.beginPath();
  for (let i = 0; i < s.length; i += 6) {
    const z = (s[i + 2]! + s[i + 5]!) / 2;
    if (z < minZ || z > maxZ) continue;
    P(s[i]!, s[i + 1]!, s[i + 2]!, a, 0);
    P(s[i + 3]!, s[i + 4]!, s[i + 5]!, b, 0);
    if (a[2]! < NEAR && b[2]! < NEAR) continue;
    // A line that runs behind the camera (the harbor grid) is cut where it crosses the near plane.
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

/**
 * One frame at `t` seconds since the stage appeared (Infinity draws her finished, for reduced motion);
 * `skyT` is the seconds since the towers arrived, so late towers fade in on their own.
 * The scan is a band of brighter rings that climbs her every few seconds.
 */
export function drawHolo(ctx: Ctx, sc: HoloScene, cam: HoloCam, ink: HoloInk, t: number, skyT = t) {
  const P = projector(cam);
  ctx.clearRect(0, 0, cam.w, cam.h);
  ctx.globalCompositeOperation = "source-over";
  ctx.lineCap = "round";

  // The harbor grid, fading away from the statue toward the far shore.
  const fade = ctx.createLinearGradient(0, cam.h * 0.45, 0, cam.h);
  fade.addColorStop(0, `rgba(${ink.dim},0)`);
  fade.addColorStop(1, `rgba(${ink.dim},0.3)`);
  ctx.strokeStyle = fade;
  ctx.lineWidth = 1;
  lines(ctx, P, sc.grid);

  ctx.globalCompositeOperation = "lighter";
  const up = ease((skyT - 0.6) / 1.6);
  // Downtown behind her.
  ctx.strokeStyle = `rgba(${ink.dim},${0.17 * up})`;
  ctx.lineWidth = 0.8;
  lines(ctx, P, sc.towers);

  // The statue's lines come up behind the drifting points, then a slow flicker and the climbing scan.
  const done = ease((t - ASSEMBLE_S * 0.55) / (ASSEMBLE_S * 0.6));
  const flicker = Number.isFinite(t) ? 0.92 + 0.08 * Math.sin(t * 7.3) * Math.sin(t * 2.1) : 1;
  if (done > 0) {
    ctx.strokeStyle = `rgba(${ink.lit},${0.16 * done})`;
    ctx.lineWidth = 1;
    lines(ctx, P, sc.base);
    ctx.strokeStyle = `rgba(${ink.lit},${0.42 * done * flicker})`;
    lines(ctx, P, sc.statue);
    if (Number.isFinite(t)) {
      const z = ((t * 12) % 70) + 40;
      ctx.strokeStyle = `rgba(${ink.lit},${0.55 * done})`;
      ctx.lineWidth = 1.4;
      lines(ctx, P, sc.statue, z - 2.5, z + 2.5);
    }
  }

  // The points: drifting in, then resting on her outline as bright beads.
  const pts = sc.points,
    from = sc.from,
    o = [0, 0, 0];
  ctx.fillStyle = `rgba(${ink.lit},${done > 0.99 ? 0.5 : 0.85})`;
  for (let i = 0; i < pts.length; i += 3) {
    // Lower points arrive first, so she builds from the ground up.
    const k = ease((t - (pts[i + 2]! / 93) * 0.9) / (ASSEMBLE_S - 0.9));
    P(
      from[i]! + (pts[i]! - from[i]!) * k,
      from[i + 1]! + (pts[i + 1]! - from[i + 1]!) * k,
      from[i + 2]! + (pts[i + 2]! - from[i + 2]!) * k,
      o,
      0,
    );
    if (o[2]! < NEAR) continue;
    const r = k < 1 ? 1.4 : 0.9;
    ctx.fillRect(o[0]! - r / 2, o[1]! - r / 2, r, r);
  }
  ctx.globalCompositeOperation = "source-over";
}
