// The 3D view's clock: the building rises once, then turns slowly; a drag or an arrow key turns it by
// hand and the slow turn picks up from there. Draws only while something moves, and not at all while
// paused (off screen or a hidden tab). Shared by the worker and the main-thread fallback.
import { draw, pitchFor, type Anchors, type Palette, type SunLayer } from "./draw";
import type { Scene } from "./scene";

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type In =
  | { t: "size"; w: number; h: number; dpr: number }
  | { t: "turn"; by: number }
  | { t: "hold"; on: boolean }
  | { t: "pause"; on: boolean }
  /** The sun view's layer; the slow turn stops while it is shown. Sent from inside the worker, never posted. */
  | { t: "layer"; layer: SunLayer | null };

const easeOut = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
/** The first view: the building's long side toward the viewer, turned a little. */
const YAW0 = -0.5;

export function start(o: {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  scene: Scene;
  pal: Palette;
  w: number;
  h: number;
  dpr: number;
  still: boolean;
  /** MOTION_MS.rise and TURN_MS, passed in: a worker cannot import StyleX token modules. */
  riseMs: number;
  turnMs: number;
  raf: (f: (t: number) => void) => unknown;
  onAnchors: (a: Anchors) => void;
}) {
  const ctx = o.canvas.getContext("2d") as Ctx | null;
  if (!ctx) return null;
  let w = o.w,
    h = o.h,
    dpr = o.dpr;
  let yaw = YAW0,
    t0 = -1,
    last = -1,
    paused = false,
    held = false,
    queued = false,
    dirty = true,
    layer: SunLayer | null = null;
  const pitch = pitchFor(o.scene.frameTop ?? o.scene.top);
  const size = () => {
    o.canvas.width = Math.round(w * dpr);
    o.canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    dirty = true;
  };
  size();
  const frame = (now: number) => {
    queued = false;
    if (paused) return;
    if (t0 < 0) t0 = now;
    const rise = o.still ? 1 : Math.max(0.002, easeOut((now - t0) / o.riseMs));
    const rising = rise < 1;
    const turning = !o.still && !held && !layer;
    if (turning && !rising && last >= 0) yaw += ((now - last) / o.turnMs) * Math.PI * 2;
    last = now;
    const moving = rising || turning;
    if (moving || dirty) {
      dirty = false;
      o.onAnchors(draw(ctx, o.scene, { yaw, pitch, w, h }, o.pal, rise, layer));
    }
    if (moving) kick();
  };
  const kick = () => {
    if (!queued) {
      queued = true;
      o.raf(frame);
    }
  };
  kick();
  return (m: In) => {
    if (m.t === "size") {
      w = m.w;
      h = m.h;
      dpr = m.dpr;
      size();
    } else if (m.t === "turn") {
      yaw += m.by;
      dirty = true;
    } else if (m.t === "hold") held = m.on;
    else if (m.t === "layer") {
      layer = m.layer;
      dirty = true;
    } else {
      paused = m.on;
      last = -1;
    }
    kick();
  };
}
