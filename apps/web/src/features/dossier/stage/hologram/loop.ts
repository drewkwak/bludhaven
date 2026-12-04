// The 3D view's clock: the building rises once, then turns slowly for an eighth of a turn and stops; a
// drag or an arrow key turns it by hand. Draws only while something moves, the slow turn on every other
// frame, and not at all while paused (off screen or a hidden tab), so an open page doesn't drain a
// phone's battery. Shared by the worker and the main-thread fallback.
import { draw, pick, pitchFor, type Anchors, type Hit, type Palette, type SunLayer } from "./draw";
import type { Scene } from "./scene";

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type In =
  /** `top`: pixels kept clear at the top for the notes on a phone, so the model is drawn under them (QA-161). */
  /** `right`: pixels kept clear on the right for the callouts on a wide stage, so the model is drawn
   *  beside them, never under them. */
  | { t: "size"; w: number; h: number; dpr: number; top?: number; right?: number }
  | { t: "turn"; by: number }
  /** Back to the first view, for the Reset view button. */
  | { t: "reset" }
  /** Zoom in (by > 1) or out on the middle of the stage. */
  | { t: "zoom"; by: number }
  | { t: "hold"; on: boolean }
  | { t: "pause"; on: boolean }
  /** The sun view's layer; the slow turn stops while it is shown. Sent from inside the worker, never posted. */
  | { t: "layer"; layer: SunLayer | null }
  /** What is under a stage point: a hover traces it, a click answers with it; x < 0 clears the trace. */
  | { t: "pick"; x: number; y: number; id: number; hover: boolean }
  /** A lot named in the page's lists, drawn like the building itself while its row is pointed at; null clears it. */
  | { t: "mark"; bbl: string | null }
  /** The theme changed: draw in the other palette. */
  | { t: "pal"; pal: Palette };

const easeOut = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
/** The first view: the building's long side toward the viewer, turned a little. */
const YAW0 = -0.5;
/** How far the slow turn goes before it stops: enough to show the building is 3D. */
const TURN_SPAN = Math.PI / 4;
/** How far the view zooms out from the fitted view, and in. */
const ZOOM_MIN = 0.5,
  ZOOM_MAX = 8;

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
  onPick?: (id: number, hit: Hit | null) => void;
}) {
  const ctx = o.canvas.getContext("2d") as Ctx | null;
  if (!ctx) return null;
  let pal = o.pal;
  let w = o.w,
    h = o.h,
    dpr = o.dpr,
    top = 0,
    right = 0;
  let yaw = YAW0,
    t0 = -1,
    last = -1,
    paused = false,
    held = false,
    queued = false,
    dirty = true,
    rise = o.still ? 1 : 0.002,
    turned = 0,
    zoom = 1,
    tick = 0,
    hl: Hit | null = null,
    mark: string | null = null,
    layer: SunLayer | null = null;
  const pitch = pitchFor(o.scene.frameTop ?? o.scene.top, o.scene.frame);
  const size = () => {
    o.canvas.width = Math.round(w * dpr);
    o.canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, top * dpr);
    dirty = true;
  };
  size();
  const frame = (now: number) => {
    queued = false;
    if (paused) return;
    if (t0 < 0) t0 = now;
    rise = o.still ? 1 : Math.max(0.002, easeOut((now - t0) / o.riseMs));
    const rising = rise < 1;
    // The slow turn holds while a lot is pointed at in the lists, so it can't swing behind the tower (QA r60).
    const turning = !o.still && !held && !layer && !mark && turned < TURN_SPAN;
    if (turning && !rising && last >= 0) {
      const by = Math.min(TURN_SPAN - turned, ((now - last) / o.turnMs) * Math.PI * 2);
      yaw += by;
      turned += by;
      // The last step of the turn is always drawn, even on a skipped frame.
      if (turned >= TURN_SPAN) dirty = true;
    }
    last = now;
    const moving = rising || turning;
    // The slow turn is a fraction of a degree a frame: every other frame looks the same and costs half.
    const skip = !rising && !dirty && tick++ % 2 === 1;
    if ((moving || dirty) && !skip) {
      dirty = false;
      const a = draw(ctx, o.scene, { yaw, pitch, w: w - right, h: h - top, zoom }, pal, rise, layer, hl, mark);
      const dn = (p: [number, number]): [number, number] => [p[0], p[1] + top];
      o.onAnchors(top ? { roof: dn(a.roof), floors: a.floors.map(dn), base: dn(a.base), plan: a.plan && dn(a.plan), mark: a.mark && dn(a.mark) } : a);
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
      top = Math.max(0, Math.min(m.top ?? 0, m.h / 2));
      right = Math.max(0, Math.min(m.right ?? 0, m.w * 0.4));
      size();
    } else if (m.t === "pal") {
      pal = m.pal;
      dirty = true;
    } else if (m.t === "turn") {
      yaw += m.by;
      dirty = true;
    } else if (m.t === "zoom") {
      zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, zoom * m.by));
      dirty = true;
    } else if (m.t === "reset") {
      yaw = YAW0;
      zoom = 1;
      turned = TURN_SPAN;
      dirty = true;
    } else if (m.t === "pick") {
      // Nothing is clickable while the building is still rising: the drawing isn't where it will be (QA-147).
      const hit = m.x < 0 || rise < 1 ? null : pick(o.scene, { yaw, pitch, w: w - right, h: h - top, zoom }, rise, layer, m.x, m.y - top);
      if (m.hover && JSON.stringify(hit) !== JSON.stringify(hl)) {
        hl = hit;
        dirty = true;
      }
      o.onPick?.(m.id, hit);
    } else if (m.t === "mark") {
      if (m.bbl !== mark) dirty = true;
      mark = m.bbl;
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
