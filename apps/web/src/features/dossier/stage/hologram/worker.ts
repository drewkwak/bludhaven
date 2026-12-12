// Off-main-thread 3D canvas & sunlight worker.
import type { FootCell } from "@bludhaven/schema/footprints";
import { buildScene, type PlanIn } from "./scene";
import { start, type In } from "./loop";
import { sunWork } from "./sunwork";
import type { Palette } from "./draw";

export type Init = {
  t: "init";
  canvas?: OffscreenCanvas;
  cells: FootCell[];
  pal: Palette;
  w: number; h: number; dpr: number; still: boolean; riseMs: number; turnMs: number;
  lot: { bbl: string; lon: number; lat: number; floors: number | null; open: { cls: string; story: number | null }[]; planned?: PlanIn[] };
};
export type SunMsg = { t: "sun"; outer?: FootCell[]; day: string; minute: number; plans: boolean } | { t: "sun"; off: true };
export type BriefMsg = { t: "brief"; outer?: FootCell[]; day: string; summer?: string };

let send: ((m: In) => void) | null = null;
let work: ReturnType<typeof sunWork> | null = null;
let shown = "";

self.onmessage = (e: MessageEvent<Init | In | SunMsg | BriefMsg>) => {
  const m = e.data;
  if (m.t === "brief") {
    if (!work) return;
    if (m.outer) work.more(m.outer);
    const b = work.brief(m.day, m.summer);
    if (b) self.postMessage({ t: "brief", b });
    return;
  }
  if (m.t === "sun") {
    if (!work) return;
    if ("off" in m) { shown = ""; send?.({ t: "layer", layer: null }); return; }
    if (m.outer) work.more(m.outer);
    if (`${m.day}|${m.plans}` !== shown) {
      const d = work.day(m.day, m.plans);
      if (!d) return;
      shown = `${m.day}|${m.plans}`;
      self.postMessage({ t: "sunday", d });
    }
    send?.({ t: "layer", layer: work.layer(m.minute) });
    return;
  }
  if (m.t !== "init") { send?.(m); return; }
  const scene = buildScene(m.cells, m.lot);
  if (!scene) { self.postMessage({ t: "none" }); return; }
  work = sunWork(scene, m.cells, m.lot);
  if (!m.canvas) return;
  const raf = typeof self.requestAnimationFrame === "function"
    ? (f: (t: number) => void) => self.requestAnimationFrame(f)
    : (f: (t: number) => void) => setTimeout(() => f(performance.now()), 16);
  send = start({
    canvas: m.canvas, scene, pal: m.pal, w: m.w, h: m.h, dpr: m.dpr, still: m.still, riseMs: m.riseMs, turnMs: m.turnMs, raf,
    onAnchors: (a) => self.postMessage({ t: "anchors", a }),
    onPick: (id, hit) => self.postMessage({ t: "pick", id, hit }),
  });
  self.postMessage({ t: "ready", top: scene.top, floors: scene.floors, lit: scene.lit });
};
