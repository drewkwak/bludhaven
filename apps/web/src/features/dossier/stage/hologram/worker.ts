// The 3D view off the main thread: the scene is drawn here on an OffscreenCanvas, so turning the
// building never competes with input on the page.
import { buildScene } from "./scene";
import { start, type In } from "./loop";
import type { Palette } from "./draw";
import type { FootCell } from "@bludhaven/schema/footprints";

export type Init = {
  t: "init";
  canvas: OffscreenCanvas;
  cells: FootCell[];
  pal: Palette;
  w: number;
  h: number;
  dpr: number;
  still: boolean;
  riseMs: number;
  turnMs: number;
  lot: { bbl: string; lon: number; lat: number; floors: number | null; open: { cls: string; story: number | null }[] };
};

let send: ((m: In) => void) | null = null;
self.onmessage = (e: MessageEvent<Init | In>) => {
  const m = e.data;
  if (m.t !== "init") {
    send?.(m);
    return;
  }
  const scene = buildScene(m.cells, m.lot);
  if (!scene) {
    self.postMessage({ t: "none" });
    return;
  }
  const raf =
    typeof self.requestAnimationFrame === "function"
      ? (f: (t: number) => void) => self.requestAnimationFrame(f)
      : (f: (t: number) => void) => setTimeout(() => f(performance.now()), 16);
  send = start({
    canvas: m.canvas,
    scene,
    pal: m.pal,
    w: m.w,
    h: m.h,
    dpr: m.dpr,
    still: m.still,
    riseMs: m.riseMs,
    turnMs: m.turnMs,
    raf,
    onAnchors: (a) => self.postMessage({ t: "anchors", a }),
  });
  self.postMessage({ t: "ready", top: scene.top, floors: scene.floors, lit: scene.lit });
};
