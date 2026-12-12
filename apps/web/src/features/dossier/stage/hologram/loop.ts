// The 3D view's clock: rises once, turns slowly an eighth of a turn, and pauses when off-screen or hidden.
import { draw, pick, pitchFor, type Anchors, type Hit, type Palette, type SunLayer } from "./draw";
import type { Scene } from "./scene";

export type In =
  | { t: "size"; w: number; h: number; dpr: number; top?: number; right?: number }
  | { t: "turn"; by: number }
  | { t: "reset" }
  | { t: "zoom"; by: number }
  | { t: "hold"; on: boolean }
  | { t: "pause"; on: boolean }
  | { t: "layer"; layer: SunLayer | null }
  | { t: "pick"; x: number; y: number; id: number; hover: boolean }
  | { t: "mark"; bbl: string | null }
  | { t: "pal"; pal: Palette };

const easeOut = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const YAW0 = -0.5, TURN_SPAN = Math.PI / 4, ZOOM_MIN = 0.5, ZOOM_MAX = 8;

export function start(o: {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  scene: Scene;
  pal: Palette;
  w: number; h: number; dpr: number; still: boolean; riseMs: number; turnMs: number;
  raf: (f: (t: number) => void) => unknown;
  onAnchors: (a: Anchors) => void;
  onPick?: (id: number, hit: Hit | null) => void;
}) {
  const ctx = o.canvas.getContext("2d");
  if (!ctx) return null;
  let { pal, w, h, dpr } = o;
  let top = 0, right = 0, yaw = YAW0, t0 = -1, last = -1, paused = false, held = false, queued = false, dirty = true;
  let rise = o.still ? 1 : 0.002, turned = 0, zoom = 1, tick = 0;
  let hl: Hit | null = null, mark: string | null = null, layer: SunLayer | null = null;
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
    const turning = !o.still && !held && !layer && !mark && turned < TURN_SPAN;
    if (turning && !rising && last >= 0) {
      const by = Math.min(TURN_SPAN - turned, ((now - last) / o.turnMs) * Math.PI * 2);
      yaw += by; turned += by;
      if (turned >= TURN_SPAN) dirty = true;
    }
    last = now;
    const moving = rising || turning;
    if ((moving || dirty) && !(!rising && !dirty && tick++ % 2 === 1)) {
      dirty = false;
      const a = draw(ctx, o.scene, { yaw, pitch, w: w - right, h: h - top, zoom }, pal, rise, layer, hl, mark);
      const dn = (p: [number, number]): [number, number] => [p[0], p[1] + top];
      o.onAnchors(top ? { roof: dn(a.roof), floors: a.floors.map(dn), base: dn(a.base), plan: a.plan && dn(a.plan), mark: a.mark && dn(a.mark) } : a);
    }
    if (moving) kick();
  };
  const kick = () => { if (!queued) { queued = true; o.raf(frame); } };
  kick();
  return (m: In) => {
    if (m.t === "size") {
      w = m.w; h = m.h; dpr = m.dpr;
      top = Math.max(0, Math.min(m.top ?? 0, m.h / 2));
      right = Math.max(0, Math.min(m.right ?? 0, m.w * 0.4));
      size();
    } else if (m.t === "pal") { pal = m.pal; dirty = true; }
    else if (m.t === "turn") { yaw += m.by; dirty = true; }
    else if (m.t === "zoom") { zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, zoom * m.by)); dirty = true; }
    else if (m.t === "reset") { yaw = YAW0; zoom = 1; turned = TURN_SPAN; dirty = true; }
    else if (m.t === "pick") {
      const hit = m.x < 0 || rise < 1 ? null : pick(o.scene, { yaw, pitch, w: w - right, h: h - top, zoom }, rise, layer, m.x, m.y - top);
      if (m.hover && JSON.stringify(hit) !== JSON.stringify(hl)) { hl = hit; dirty = true; }
      o.onPick?.(m.id, hit);
    } else if (m.t === "mark") { if (m.bbl !== mark) dirty = true; mark = m.bbl; }
    else if (m.t === "hold") held = m.on;
    else if (m.t === "layer") { layer = m.layer; dirty = true; }
    else { paused = m.on; last = -1; }
    kick();
  };
}
