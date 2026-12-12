// The donate page's Statue of Liberty hologram stage (lazy chunk): 3D contour geometry (statue.bin),
// Fort Wood & pedestal, perspective 2D canvas renderer, and pointer-draggable orbit camera.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import statueUrl from "./statue.bin?url";

type Segs = number[];
interface HoloScene { statue: Float32Array; base: Float32Array; points: Float32Array; from: Float32Array; grid: Float32Array }
interface HoloCam { w: number; h: number; yaw: number; pitch: number }
interface HoloInk { lit: string; dim: string }

const FACE = -Math.PI / 4;
const BASE_Z = 47;
const TARGET = [0, 0, 69] as const;
const DIST = 300;
const NEAR = 5;
const ASSEMBLE_S = 2.2;
const SPIN = (Math.PI * 2) / 64;
const START = FACE - 0.7;
const PITCH = 0.03;
const DRAG = 0.008;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
const rgbOf = (css: string) => css.match(/\d+(\.\d+)?/g)?.slice(0, 3).join(",") ?? "255,255,255";

function loop(out: Segs, pts: [number, number, number][]) {
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
    out.push(a[0], a[1], a[2], b[0], b[1], b[2]);
  }
}

function place(segs: Segs): Segs {
  const fx = Math.cos(FACE), fy = Math.sin(FACE), rx = fy, ry = -fx;
  const out: Segs = Array.from({ length: segs.length }, () => 0);
  for (let i = 0; i < segs.length; i += 3) {
    const u = segs[i]!, v = segs[i + 1]!;
    out[i] = u * rx + v * fx; out[i + 1] = u * ry + v * fy; out[i + 2] = segs[i + 2]!;
  }
  return out;
}

function pedestal(): Segs {
  const segs: Segs = [];
  const star: [number, number][] = Array.from({ length: 22 }, (_, i) => {
    const a = (i / 22) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 31 : 46;
    return [Math.cos(a) * r, Math.sin(a) * r];
  });
  for (const z of [0, 3.5, 7]) loop(segs, star.map(([u, v]) => [u, v, z]));
  for (const [u, v] of star) segs.push(u, v, 0, u, v, 7);
  const steps: [number, number][] = [[7, 21], [12, 21], [12, 17.5], [27, 16.5], [27, 14], [42, 13.5], [42, 15], [44, 15], [44, 13], [47, 12.5]];
  const corners = (h: number, z: number): [number, number, number][] => [[-h, -h, z], [h, -h, z], [h, h, z], [-h, h, z]];
  for (let i = 1; i < steps.length; i++) {
    const [z0, h0] = steps[i - 1]!, [z1, h1] = steps[i]!;
    if (z0 === z1) { loop(segs, corners(h1, z1)); continue; }
    for (let z = z0; z <= z1 + 1e-6; z += Math.max(1, (z1 - z0) / Math.ceil((z1 - z0) / 3)))
      loop(segs, corners(lerp(h0, h1, (z - z0) / (z1 - z0)), z));
    for (const [cu, cv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) segs.push(cu * h0, cv * h0, z0, cu * h1, cv * h1, z1);
  }
  return place(segs);
}

function figureOf(buf: ArrayBuffer): Segs {
  const d = new Int16Array(buf), segs: Segs = [];
  let i = 1;
  for (let k = d[0] ?? 0; k > 0; k--) {
    const z = BASE_Z + d[i]! / 100;
    let loops = d[i + 1]!;
    i += 2;
    for (; loops > 0; loops--) {
      const n = d[i++]!;
      for (let j = 1; j < n; j++) {
        const a = i + (j - 1) * 2, b = i + j * 2;
        segs.push(d[a]! / 100, d[a + 1]! / 100, z, d[b]! / 100, d[b + 1]! / 100, z);
      }
      i += n * 2;
    }
  }
  return place(segs);
}

function holoScene(statue: Segs, base: Segs): HoloScene {
  const seen = new Set<string>(), pts: number[] = [];
  for (let i = 0; i < statue.length; i += 3) {
    const k = `${Math.round(statue[i]!)},${Math.round(statue[i + 1]!)},${Math.round(statue[i + 2]!)}`;
    if (!seen.has(k)) { seen.add(k); pts.push(statue[i]!, statue[i + 1]!, statue[i + 2]!); }
  }
  let seed = 7;
  const r = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  const from = new Float32Array(pts.length);
  for (let i = 0; i < pts.length; i += 3) {
    const a = r() * Math.PI * 2, d = 40 + r() * 260;
    from[i] = Math.cos(a) * d; from[i + 1] = Math.sin(a) * d; from[i + 2] = r() * 30;
  }
  const g: number[] = [];
  for (let k = -800; k <= 800; k += 40) g.push(k, -800, 0, k, 800, 0, -800, k, 0, 800, k, 0);
  return { statue: new Float32Array(statue), base: new Float32Array(base), points: new Float32Array(pts), from, grid: new Float32Array(g) };
}

function projector(cam: HoloCam) {
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const ex = TARGET[0] + Math.cos(cam.yaw) * cp * DIST, ey = TARGET[1] + Math.sin(cam.yaw) * cp * DIST, ez = TARGET[2] + sp * DIST;
  let fx = TARGET[0] - ex, fy = TARGET[1] - ey, fz = TARGET[2] - ez;
  const fl = Math.hypot(fx, fy, fz); fx /= fl; fy /= fl; fz /= fl;
  let rx = fy, ry = -fx; const rl = Math.hypot(rx, ry); rx /= rl; ry /= rl;
  const ux = ry * fz, uy = -rx * fz, uz = rx * fy - ry * fx;
  const f = Math.min(cam.h * 5, cam.w * 5.6), cx = cam.w / 2, cy = cam.h * 0.5;
  return (x: number, y: number, z: number, o: number[], at: number) => {
    const dx = x - ex, dy = y - ey, dz = z - ez, d = dx * fx + dy * fy + dz * fz;
    o[at] = cx + ((dx * rx + dy * ry) / d) * f;
    o[at + 1] = cy - ((dx * ux + dy * uy + dz * uz) / d) * f;
    o[at + 2] = d;
  };
}

function drawLines(ctx: CanvasRenderingContext2D, P: ReturnType<typeof projector>, segs: Float32Array) {
  const a = [0, 0, 0], b = [0, 0, 0];
  ctx.beginPath();
  for (let i = 0; i < segs.length; i += 6) {
    P(segs[i]!, segs[i + 1]!, segs[i + 2]!, a, 0);
    P(segs[i + 3]!, segs[i + 4]!, segs[i + 5]!, b, 0);
    if (a[2]! < NEAR && b[2]! < NEAR) continue;
    if (a[2]! < NEAR || b[2]! < NEAR) {
      const k = (NEAR - a[2]!) / (b[2]! - a[2]!);
      P(segs[i]! + (segs[i + 3]! - segs[i]!) * k, segs[i + 1]! + (segs[i + 4]! - segs[i + 1]!) * k, segs[i + 2]! + (segs[i + 5]! - segs[i + 2]!) * k, a[2]! < NEAR ? a : b, 0);
    }
    ctx.moveTo(a[0]!, a[1]!); ctx.lineTo(b[0]!, b[1]!);
  }
  ctx.stroke();
}

function drawHolo(ctx: CanvasRenderingContext2D, sc: HoloScene, cam: HoloCam, ink: HoloInk, t: number) {
  const P = projector(cam);
  ctx.clearRect(0, 0, cam.w, cam.h);
  ctx.globalCompositeOperation = "source-over";
  ctx.lineCap = "round"; ctx.lineWidth = 1;
  const fade = ctx.createLinearGradient(0, cam.h * 0.5, 0, cam.h);
  fade.addColorStop(0, `rgba(${ink.dim},0)`); fade.addColorStop(1, `rgba(${ink.dim},0.22)`);
  ctx.strokeStyle = fade;
  drawLines(ctx, P, sc.grid);
  ctx.globalCompositeOperation = "lighter";
  const done = ease((t - ASSEMBLE_S * 0.55) / (ASSEMBLE_S * 0.6));
  if (done > 0) {
    const o = [0, 0, 0, 0, 0, 0]; P(0, 0, 47, o, 0); P(0, 0, 15, o, 3);
    const fall = ctx.createLinearGradient(0, o[1]!, 0, o[4]!);
    fall.addColorStop(0, `rgba(${ink.lit},${0.18 * done})`); fall.addColorStop(1, `rgba(${ink.lit},0)`);
    ctx.strokeStyle = fall; drawLines(ctx, P, sc.base);
    ctx.strokeStyle = `rgba(${ink.lit},${0.4 * done})`; drawLines(ctx, P, sc.statue);
  }
  const fadeOut = 1 - ease((t - ASSEMBLE_S) / 1.2);
  if (fadeOut <= 0) return void (ctx.globalCompositeOperation = "source-over");
  const pts = sc.points, from = sc.from, o = [0, 0, 0];
  ctx.fillStyle = `rgba(${ink.lit},${0.8 * fadeOut})`;
  for (let i = 0; i < pts.length; i += 3) {
    const k = ease((t - ((pts[i + 2]! - 47) / 46) * 0.9) / (ASSEMBLE_S - 0.9));
    P(from[i]! + (pts[i]! - from[i]!) * k, from[i + 1]! + (pts[i + 1]! - from[i + 1]!) * k, from[i + 2]! + (pts[i + 2]! - from[i + 2]!) * k, o, 0);
    if (o[2]! >= NEAR) ctx.fillRect(o[0]! - 0.6, o[1]! - 0.6, 1.2, 1.2);
  }
  ctx.globalCompositeOperation = "source-over";
}

export default function LibertyStage({ label }: { label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current, ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const cs = getComputedStyle(c);
    const ink: HoloInk = { lit: rgbOf(cs.color), dim: rgbOf(cs.borderTopColor) };
    let scene: HoloScene | undefined, w = 0, h = 0, yaw = START, spin = SPIN, t0 = 0, last = 0, id = 0, seen = true, held: number | undefined;
    const size = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = c.clientWidth; h = c.clientHeight;
      c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    size();
    const once = () => scene && drawHolo(ctx, scene, { w, h, yaw: START, pitch: PITCH }, ink, Infinity);
    const frame = (now: number) => {
      id = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
      if (!seen || !scene) return;
      if (held === undefined) { spin += (SPIN - spin) * Math.min(1, dt * 1.5); yaw += spin * dt; }
      drawHolo(ctx, scene, { w, h, yaw, pitch: PITCH }, ink, (now - t0) / 1000);
    };
    const ro = new ResizeObserver(() => { size(); if (still) once(); }); ro.observe(c);
    const io = new IntersectionObserver(([e]) => { seen = !!e?.isIntersecting; last = 0; }); io.observe(c);
    const down = (e: PointerEvent) => { held = e.clientX; spin = 0; c.setPointerCapture(e.pointerId); };
    const move = (e: PointerEvent) => { if (held === undefined) return; const d = (e.clientX - held) * DRAG; held = e.clientX; yaw -= d; spin = -d * 20; };
    const up = () => { held = undefined; };
    if (!still) { c.addEventListener("pointerdown", down); c.addEventListener("pointermove", move); c.addEventListener("pointerup", up); c.addEventListener("pointercancel", up); }
    let live = true;
    void fetch(statueUrl)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((buf) => {
        if (!live) return;
        scene = holoScene(figureOf(buf), pedestal());
        t0 = performance.now();
        if (still) once(); else id = requestAnimationFrame(frame);
      }).catch(() => {});
    return () => {
      live = false; cancelAnimationFrame(id); ro.disconnect(); io.disconnect();
      c.removeEventListener("pointerdown", down); c.removeEventListener("pointermove", move);
      c.removeEventListener("pointerup", up); c.removeEventListener("pointercancel", up);
    };
  }, []);
  return <canvas ref={ref} role="img" aria-label={label} {...stylex.props(s.canvas)} />;
}

const s = stylex.create({
  canvas: { display: "block", width: "100%", height: "100%", color: color.better, borderColor: color.fg3, borderWidth: 0, touchAction: "pan-y", cursor: { default: "grab", ":active": "grabbing" } },
});
