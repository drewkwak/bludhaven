// The donate page's hologram stage (features/money/holo): the Statue of Liberty in light (contour
// lines cut from a 3D scan, statue.bin, made by scripts/liberty/slice.ts), Lower
// Manhattan behind her from the city's footprints. Her points drift in on first view; then she turns a
// little back and forth, and the pointer swings the camera around her. With reduced motion she is
// drawn once, finished. Loaded on its own chunk; the drawing pauses when the stage is off screen.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { getSkyline } from "./facts";
import { drawHolo, holoScene, type HoloInk, type HoloScene } from "./holo";
import { figureOf, pedestal, points, towardOf } from "./liberty";
import statueUrl from "./statue.bin?url";

/** How far the camera swings, radians: her idle turn and the pointer's reach. */
const DRIFT = 0.16;
const REACH = 0.3;
/** Frames a second while she moves; the eye doesn't need more for slow light. */
const FPS = 30;
/** The camera's rest height, radians above her middle: nearly level, as from a boat. */
const PITCH = 0.02;

/** A computed CSS color to "r,g,b" for the canvas. */
const rgbOf = (css: string) =>
  css
    .match(/\d+(\.\d+)?/g)
    ?.slice(0, 3)
    .join(",") ?? "255,255,255";

export default function LibertyStage({ label }: { label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    // The pedestal first; her figure, cut from a scan, arrives as its own small file.
    let scene: HoloScene = holoScene([], pedestal(), []);
    // The tokens' colors, as the canvas needs them: the canvas's own color and border color.
    const cs = getComputedStyle(c);
    const ink: HoloInk = { lit: rgbOf(cs.color), dim: rgbOf(cs.borderTopColor) };
    let w = 0,
      h = 0;
    const size = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = c.clientWidth;
      h = c.clientHeight;
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    size();
    let yaw = 0,
      aim = 0,
      pitch = PITCH,
      aimPitch = PITCH;
    let t0 = performance.now();
    // Where the camera looks across her: toward Lower Manhattan, then its towers' own centre once they arrive.
    let dir = Math.atan2(2087, 2744),
      aimDir = dir;
    let sky0 = t0,
      last = 0,
      id = 0,
      seen = true;
    const frame = (now: number) => {
      id = requestAnimationFrame(frame);
      if (!seen || now - last < 1000 / FPS - 2) return;
      last = now;
      const t = (now - t0) / 1000;
      yaw += (aim + Math.sin(t / 9) * DRIFT - yaw) * 0.06;
      pitch += (aimPitch - pitch) * 0.06;
      dir += (aimDir - dir) * 0.06;
      drawHolo(ctx, scene, { w, h, yaw, pitch, toward: dir }, ink, t, (now - sky0) / 1000);
    };
    const once = () => drawHolo(ctx, scene, { w, h, yaw: 0, pitch, toward: aimDir }, ink, Infinity);
    if (still) once();
    else id = requestAnimationFrame(frame);

    const ro = new ResizeObserver(() => {
      size();
      if (still) once();
    });
    ro.observe(c);
    const io = new IntersectionObserver(([e]) => (seen = !!e?.isIntersecting));
    io.observe(c);
    const move = (e: PointerEvent) => {
      const r = c.getBoundingClientRect();
      aim = ((e.clientX - r.left) / Math.max(1, r.width) - 0.5) * 2 * REACH;
      aimPitch = PITCH + Math.max(-0.5, Math.min(0.5, (e.clientY - r.top) / Math.max(1, r.height) - 0.5)) * 0.12;
    };
    const leave = () => {
      aim = 0;
      aimPitch = PITCH;
    };
    if (!still) {
      c.addEventListener("pointermove", move);
      c.addEventListener("pointerleave", leave);
    }
    let live = true;
    void fetch(statueUrl)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((buf) => {
        if (!live) return;
        const fig = figureOf(buf);
        scene = { ...holoScene(fig, [], points(fig)), base: scene.base, sky: scene.sky };
        // She assembles from when she arrives, not from when the stage appeared.
        t0 = performance.now();
        if (still) once();
      })
      .catch(() => {});
    // The city behind her arrives after she does; until then the harbor is empty.
    void getSkyline()
      .then((sky) => {
        if (!live || !sky.length) return;
        scene = { ...scene, sky };
        aimDir = towardOf(sky) ?? aimDir;
        // Towers that arrive after she has started fade in from their own start.
        sky0 = Math.max(t0, performance.now() - 600);
        if (still) once();
      })
      .catch(() => {});
    return () => {
      live = false;
      cancelAnimationFrame(id);
      ro.disconnect();
      io.disconnect();
      c.removeEventListener("pointermove", move);
      c.removeEventListener("pointerleave", leave);
    };
  }, []);
  return <canvas ref={ref} role="img" aria-label={label} {...stylex.props(s.canvas)} />;
}

const s = stylex.create({
  canvas: {
    display: "block",
    width: "100%",
    height: "100%",
    color: color.better,
    borderColor: color.fg3,
    borderWidth: 0,
    touchAction: "pan-y",
  },
});
