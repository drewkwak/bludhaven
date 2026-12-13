// The donate page's hologram stage (features/money/holo): the Statue of Liberty in light, as contour
// lines cut from a 3D scan (statue.bin, made by scripts/liberty/slice.ts). Her points drift in when
// she arrives; then the camera circles her slowly at a steady pace, and dragging across the stage
// turns her by hand. With reduced motion she is drawn once, finished. Loaded on its own chunk; the
// drawing pauses when the stage is off screen.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, useState } from "react";
import { part } from "@bludhaven/ui";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { m } from "../../paraglide/messages.js";
import { drawHolo, holoScene, type HoloInk, type HoloScene } from "./holo";
import { FACE, figureOf, pedestal, points } from "./liberty";
import statueUrl from "./statue.bin?url";

/** The camera's turn around her, radians a second: a full circle in about a minute. */
const SPIN = (Math.PI * 2) / 64;
/** Where the camera starts: three-quarters on, off her right shoulder. */
const START = FACE - 0.7;
/** The camera's height, radians above her middle: nearly level, as from a boat. */
const PITCH = 0.03;
/** Radians of turn per pixel dragged. */
const DRAG = 0.008;
/** The fastest she is redrawn, frames a second: her turn is slow, and more only spends the battery. */
const FPS = 30;
/** A frame that takes longer than this, in ms, drops her canvas to one pixel per CSS pixel. */
const HEAVY_MS = 12;

/** A computed CSS color to "r,g,b" for the canvas. */
const rgbOf = (css: string) =>
  css
    .match(/\d+(\.\d+)?/g)
    ?.slice(0, 3)
    .join(",") ?? "255,255,255";

export default function LibertyStage({ label }: { label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  // She keeps turning for as long as the page is open, so a reader can stop her (WCAG 2.2.2).
  // Shown only once she moves: with reduced motion she is drawn once and holds still.
  const [moving, setMoving] = useState(false);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  pausedRef.current = paused;
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    let scene: HoloScene | undefined;
    // The tokens' colors, as the canvas needs them: the canvas's own color and border color.
    const cs = getComputedStyle(c);
    const ink: HoloInk = { lit: rgbOf(cs.color), dim: rgbOf(cs.borderTopColor) };
    let w = 0,
      h = 0;
    // Two device pixels per CSS pixel at most, and one once her frames prove heavy on this device.
    let cap = 2;
    const size = () => {
      const dpr = Math.min(cap, window.devicePixelRatio || 1);
      w = c.clientWidth;
      h = c.clientHeight;
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    size();
    let yaw = START,
      spin = SPIN,
      t0 = 0,
      last = 0,
      id = 0,
      seen = true,
      held: number | undefined,
      cost = 0,
      next = 0;
    const frame = (now: number) => {
      id = requestAnimationFrame(frame);
      // Redrawn at most FPS times a second, and spaced out further on a device where a frame is
      // slow, so drawing her never holds the page's main thread (a slow runner spent seconds a frame).
      if (now < next) return;
      // Time stops while she is off screen, so she picks up where she was.
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      if (!seen || !scene) return;
      // Paused: nothing moves, not even her shimmer, until she is dragged or played again.
      if (pausedRef.current && held === undefined) return;
      // After a drag, the turn eases back up to its steady pace.
      if (held === undefined) {
        spin += (SPIN - spin) * Math.min(1, dt * 1.5);
        yaw += spin * dt;
      }
      const t = performance.now();
      drawHolo(ctx, scene, { w, h, yaw, pitch: PITCH }, ink, (now - t0) / 1000);
      const took = performance.now() - t;
      cost = cost ? cost * 0.8 + took * 0.2 : took;
      next = now + Math.max(1000 / FPS, cost * 4);
      if (cost > HEAVY_MS && cap > 1) {
        cap = 1;
        size();
      }
    };
    const once = () => scene && drawHolo(ctx, scene, { w, h, yaw: START, pitch: PITCH }, ink, Infinity);

    const ro = new ResizeObserver(() => {
      size();
      if (still) once();
    });
    ro.observe(c);
    const io = new IntersectionObserver(([e]) => {
      seen = !!e?.isIntersecting;
      last = 0;
    });
    io.observe(c);
    const down = (e: PointerEvent) => {
      held = e.clientX;
      spin = 0;
      c.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (held === undefined) return;
      const d = (e.clientX - held) * DRAG;
      held = e.clientX;
      yaw -= d;
      // Let go mid-swing and she keeps turning that way, then settles to her own pace.
      spin = -d * 20;
    };
    const up = () => (held = undefined);
    if (!still) {
      c.addEventListener("pointerdown", down);
      c.addEventListener("pointermove", move);
      c.addEventListener("pointerup", up);
      c.addEventListener("pointercancel", up);
    }
    let live = true;
    void fetch(statueUrl)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((buf) => {
        if (!live) return;
        const fig = figureOf(buf);
        scene = holoScene(fig, pedestal(), points(fig));
        t0 = performance.now();
        if (still) once();
        else {
          id = requestAnimationFrame(frame);
          setMoving(true);
        }
      })
      .catch(() => {});
    return () => {
      live = false;
      cancelAnimationFrame(id);
      ro.disconnect();
      io.disconnect();
      c.removeEventListener("pointerdown", down);
      c.removeEventListener("pointermove", move);
      c.removeEventListener("pointerup", up);
      c.removeEventListener("pointercancel", up);
    };
  }, []);
  return (
    <div {...stylex.props(s.box)}>
      <canvas ref={ref} role="img" aria-label={label} {...stylex.props(s.canvas)} />
      {moving ? (
        <button type="button" onClick={() => setPaused((p) => !p)} {...stylex.props(part.btn, part.quiet, s.pause)}>
          {paused ? m.donate_stage_play() : m.donate_stage_pause()}
        </button>
      ) : null}
    </div>
  );
}

const s = stylex.create({
  box: { position: "relative", width: "100%", height: "100%" },
  // Centered under her: the stage fades out toward its sides on wide screens.
  pause: { position: "absolute", left: "50%", translate: "-50% 0", bottom: space.s2 },
  canvas: {
    display: "block",
    width: "100%",
    height: "100%",
    color: color.better,
    borderColor: color.fg3,
    borderWidth: 0,
    touchAction: "pan-y",
    cursor: { default: "grab", ":active": "grabbing" },
  },
});
