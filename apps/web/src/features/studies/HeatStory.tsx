// The heat study's scrolling story. The whole city fills the screen, tilted like the start page's
// Skyline, and stays pinned while the steps scroll over its left side; each step turns, zooms or
// recolors it. The land is every 250 m block with any 311 request, so the city's shape comes from
// the same data as the dots. The rise is shown as dots and, for the few blocks that carry it, as
// towers: no heatmap. Everything is drawn on one canvas at the screen's resolution through a small
// camera (spin, tilt, perspective), so it stays sharp at any zoom, and every dot can be hovered or
// tapped. The numbers in the steps are computed here from the published files the map draws.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useMemo, useRef, useState } from "react";
import palettes from "@bludhaven/ui/palettes.json";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { RootManifest } from "@bludhaven/schema";
import { centerOf, mercX, mercY, radiusFor, type HexFile } from "@bludhaven/schema/hex";
import { loadCube, loadIds, loadManifest, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { changeColor } from "../guide/BlockMarks";

const P = palettes.dark;
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const CAT = "heat-hot-water";
const FROM = 2021;
/** Share of the net rise the towers carry. */
const PART = 0.5;
/** The zoomed step's box: the Bronx and Upper Manhattan (lon, lat). */
const NORTH = [-73.97, 40.79, -73.82, 40.9] as const;
/** Perspective distance, in CSS pixels. */
const EYE = 1400;
/** The tallest tower, as a share of the stage's height. */
const TALL = 0.32;
/** The closest the camera comes: this many Mercator metres across, so a small neighborhood stays in context. */
const MIN_SPAN = 12000;

interface Cell {
  lon: number;
  lat: number;
  x: number;
  y: number;
  /** One count per year, FROM to the last full year. */
  n: number[];
  rise: number;
  top: boolean;
  nta: string;
}
interface Story {
  years: number[];
  city: number[];
  cells: Cell[];
  /** Every block with any 311 request: the land. */
  land: Float64Array;
  topCount: number;
  topShare: number;
  box: [number, number, number, number];
  nta: { id: string; name: string; a: number; z: number; rank: number }[];
}
interface Cam {
  x: number;
  y: number;
  /** Pixels per Mercator metre. */
  s: number;
  spin: number;
  tilt: number;
}

const toWorld = (lon: number, lat: number) => [mercX(lon), -mercY(lat)] as const;

async function loadStory(): Promise<Story | undefined> {
  const root = await pubJson<RootManifest>("manifest.json");
  const m = await loadManifest(root, {}, "311x");
  const path = m?.files?.[`hex.250.${CAT}`];
  const allPath = m?.files?.["hex.250"];
  if (!m || !path) return undefined;
  const head = m.headline as
    { partialYear?: number; city?: { years: number[] }; cityByCategory?: Record<string, number[]> } | undefined;
  const [f, all] = await Promise.all([pubJson<HexFile>(path), allPath ? pubJson<HexFile>(allPath) : undefined]);
  const last = Math.max(...f.periods.map(Number).filter((y) => y !== head?.partialYear));
  const years = Array.from({ length: last - FROM + 1 }, (_, i) => FROM + i);
  const pi = years.map((y) => f.periods.indexOf(String(y)));
  const PN = f.periods.length;

  let places: Places | undefined;
  try {
    const geo = await loadManifest(root, {}, "geo");
    places = geo?.files?.places ? await pubJson<Places>(geo.files.places) : undefined;
  } catch {
    // Names are extra: the story still runs without them.
  }
  const ntaList = places ? Object.entries(places.nta) : [];
  const nearestNta = (lon: number, lat: number) => {
    let best = "",
      d = Infinity;
    const k = Math.cos((lat * Math.PI) / 180);
    for (const [id, [, , x, y]] of ntaList) {
      const e = ((x - lon) * k) ** 2 + (y - lat) ** 2;
      if (e < d) {
        d = e;
        best = id;
      }
    }
    return best;
  };

  const R = radiusFor(f.width);
  const cells: Cell[] = [];
  for (let i = 0; i < f.cells.length / 2; i++) {
    const n = pi.map((p) => (p < 0 ? 0 : (f.n[i * PN + p] ?? 0)));
    if (n.every((v) => v === 0)) continue;
    const [lon, lat] = centerOf(f.cells[2 * i]! + f.q0, f.cells[2 * i + 1]! + f.r0, R);
    const [x, y] = toWorld(lon, lat);
    cells.push({ lon, lat, x, y, n, rise: n[n.length - 1]! - n[0]!, top: false, nta: nearestNta(lon, lat) });
  }
  // The fewest blocks whose rises add up to PART of the net rise.
  const net = cells.reduce((a, c) => a + c.rise, 0);
  let acc = 0,
    topCount = 0;
  for (const c of [...cells].sort((a, b) => b.rise - a.rise)) {
    if (acc >= net * PART || c.rise <= 0) break;
    acc += c.rise;
    c.top = true;
    topCount++;
  }
  // Big dots last, so a big change is never buried.
  cells.sort((a, b) => Math.max(...a.n) - Math.max(...b.n));

  const landSrc = all ?? f;
  const RL = radiusFor(landSrc.width);
  const land = new Float64Array(landSrc.cells.length);
  for (let i = 0; i < landSrc.cells.length / 2; i++) {
    const [lon, lat] = centerOf(landSrc.cells[2 * i]! + landSrc.q0, landSrc.cells[2 * i + 1]! + landSrc.r0, RL);
    const [x, y] = toWorld(lon, lat);
    land[2 * i] = x;
    land[2 * i + 1] = y;
  }
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (let i = 0; i < land.length; i += 2) {
    x0 = Math.min(x0, land[i]!);
    x1 = Math.max(x1, land[i]!);
    y0 = Math.min(y0, land[i + 1]!);
    y1 = Math.max(y1, land[i + 1]!);
  }
  const cityAll = head?.cityByCategory?.[CAT] ?? [];
  const cityYears = head?.city?.years ?? [];
  const city = years.map((y, i) => cityAll[cityYears.indexOf(y)] ?? cells.reduce((a, c) => a + c.n[i]!, 0));

  // Neighborhoods: the category's series by 2020 neighborhood, ranked by the size of the rise.
  let nta: Story["nta"] = [];
  try {
    const c = m.cubes[`311x.nta.2020.${CAT}`];
    if (c?.series?.nominal && c.ids && places) {
      const [ids, cube] = await Promise.all([loadIds(c.ids), loadCube(c.series.nominal)]);
      const val = (y: number) => cube.years.find((v) => v.year === y)?.value;
      const a = val(FROM),
        z = val(last);
      if (a && z) {
        const rows = ids
          .map((id, i) => ({
            id,
            name: places!.nta[id]?.[0] ?? id,
            a: a[i]! * (c.scale ?? 1),
            z: z[i]! * (c.scale ?? 1),
            rank: 0,
          }))
          .filter((r) => r.a < 60000 && r.z < 60000 && r.a + r.z > 0 && places!.nta[r.id]);
        [...rows].sort((p, q) => q.z - q.a - (p.z - p.a)).forEach((r, i) => (r.rank = i + 1));
        nta = rows.sort((p, q) => p.name.localeCompare(q.name));
      }
    }
  } catch {
    // The picker is extra.
  }
  return { years, city, cells, land, topCount, topShare: net > 0 ? acc / net : 0, box: [x0, y0, x1, y1], nta };
}

const ordinal = (n: number) =>
  `${n}${["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10 < 4 ? n % 10 : 0]}`;

export function HeatStory() {
  const [story, setStory] = useState<Story | null | undefined>();
  const [step, setStep] = useState(0);
  const [progress, setProgress] = useState(0);
  const [hot, setHot] = useState<{ c: Cell; x: number; y: number } | null>(null);
  const [pick, setPick] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const steps = useRef<(HTMLElement | null)[]>([]);
  const cam = useRef<Cam | null>(null);
  const layer = useRef({ year: 0, change: 0, top: 0, rise: 0, pick: 0 });
  const screen = useRef<Float32Array>(new Float32Array(0));
  const kick = useRef<() => void>(() => {});

  useEffect(() => {
    loadStory().then(
      (s) => setStory(s ?? null),
      () => setStory(null),
    );
  }, []);

  // Which step is at the reading line, and how far through the year step the reader is.
  useEffect(() => {
    const on = () => {
      const mid = innerHeight * 0.6;
      let s = 0;
      steps.current.forEach((el, i) => {
        if (el && el.getBoundingClientRect().top < mid) s = i;
      });
      setStep(s);
      const yr = steps.current[1];
      if (yr) {
        const r = yr.getBoundingClientRect();
        setProgress(Math.min(1, Math.max(0, (mid - r.top) / Math.max(1, r.height - innerHeight * 0.3))));
      }
    };
    on();
    document.addEventListener("scroll", on, { capture: true, passive: true });
    addEventListener("resize", on);
    return () => {
      document.removeEventListener("scroll", on, { capture: true });
      removeEventListener("resize", on);
    };
  }, [story]);

  const picked = story?.nta.find((n) => n.id === pick);
  const last = (story?.years.length ?? 1) - 1;
  const yearAt = step === 0 ? 0 : step === 1 ? progress * last : last;

  // Where each step points the camera and what it shows.
  const target = useMemo(() => {
    if (!story) return null;
    const [x0, y0, x1, y1] = story.box;
    let box: [number, number, number, number] = [x0, y0, x1, y1];
    let spin = -24,
      tilt = 52;
    if (step === 4) {
      const [a, b] = toWorld(NORTH[0], NORTH[3]);
      const [c, d] = toWorld(NORTH[2], NORTH[1]);
      box = [a, b, c, d];
      spin = -8;
      tilt = 58;
    } else if (step === 5 && picked) {
      const mine = story.cells.filter((c) => c.nta === picked.id);
      if (mine.length) {
        const pad = 900;
        box = [
          Math.min(...mine.map((c) => c.x)) - pad,
          Math.min(...mine.map((c) => c.y)) - pad,
          Math.max(...mine.map((c) => c.x)) + pad,
          Math.max(...mine.map((c) => c.y)) + pad,
        ];
        spin = -16;
        tilt = 50;
      }
    } else if (step === 0) {
      spin = -10;
      tilt = 30;
    }
    return {
      box,
      spin,
      tilt,
      year: yearAt,
      change: step >= 2 ? 1 : 0,
      top: step === 3 || step === 4 ? 1 : 0,
      rise: step === 3 || step === 4 ? 1 : 0,
      pick: step === 5 && picked ? 1 : 0,
    };
  }, [story, step, yearAt, picked]);

  // One loop eases the camera and the layers toward the step's target, draws, and stops when still.
  useEffect(() => {
    const el = canvas.current;
    const g = el?.getContext("2d");
    if (!el || !g || !story || !target) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const big = Math.sqrt(Math.max(1, ...story.cells.map((c) => Math.max(...c.n))));
    const bigRise = Math.max(1, ...story.cells.map((c) => c.rise));
    const frame = () => {
      raf = 0;
      const w = el.clientWidth,
        h = el.clientHeight,
        dpr = devicePixelRatio || 1;
      if (!w || !h) return;
      if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) {
        el.width = Math.round(w * dpr);
        el.height = Math.round(h * dpr);
      }
      // The text panels cover the left on a wide screen, so the city centers in what is left.
      const wide = w >= 900;
      const cx0 = wide ? w * 0.62 : w / 2;
      const cy0 = wide ? h * 0.52 : h * 0.6;
      const room = wide ? w * 0.62 : w;
      let [bx0, by0, bx1, by1] = target.box;
      const grow = (a: number, b: number) => Math.max(0, (MIN_SPAN - (b - a)) / 2);
      const gx = grow(bx0, bx1),
        gy = grow(by0, by1);
      [bx0, bx1, by0, by1] = [bx0 - gx, bx1 + gx, by0 - gy, by1 + gy];
      const want: Cam = {
        x: (bx0 + bx1) / 2,
        y: (by0 + by1) / 2,
        s: Math.min((room * 0.95) / (bx1 - bx0), (h * 1.15) / (by1 - by0)),
        spin: target.spin,
        tilt: target.tilt,
      };
      const c = (cam.current ??= { ...want });
      const v = layer.current;
      const e = still ? 1 : 0.1;
      c.x += (want.x - c.x) * e;
      c.y += (want.y - c.y) * e;
      c.s *= Math.pow(want.s / c.s, e);
      c.spin += (want.spin - c.spin) * e;
      c.tilt += (want.tilt - c.tilt) * e;
      v.year += (target.year - v.year) * (still ? 1 : 0.2);
      for (const k of ["change", "top", "rise", "pick"] as const) v[k] += (target[k] - v[k]) * e;
      const moving =
        Math.abs(want.x - c.x) * c.s > 0.3 ||
        Math.abs(want.y - c.y) * c.s > 0.3 ||
        Math.abs(Math.log(want.s / c.s)) > 0.001 ||
        Math.abs(want.spin - c.spin) > 0.05 ||
        Math.abs(want.tilt - c.tilt) > 0.05 ||
        Math.abs(target.year - v.year) > 0.002 ||
        (["change", "top", "rise", "pick"] as const).some((k) => Math.abs(target[k] - v[k]) > 0.003);

      const sa = Math.sin((c.spin * Math.PI) / 180),
        ca = Math.cos((c.spin * Math.PI) / 180);
      const st = Math.sin((c.tilt * Math.PI) / 180),
        ct = Math.cos((c.tilt * Math.PI) / 180);
      // World point to screen: turn, tilt away, then perspective (near side larger).
      const out = [0, 0, 0];
      const project = (x: number, y: number) => {
        const dx = (x - c.x) * c.s,
          dy = (y - c.y) * c.s;
        const rx = dx * ca - dy * sa,
          ry = dx * sa + dy * ca;
        const k = EYE / (EYE - ry * st);
        out[0] = cx0 + rx * k;
        out[1] = cy0 + ry * ct * k;
        out[2] = k;
        return k > 0;
      };

      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      // Land: one path of small discs, one fill.
      const landR = Math.max(0.7, 125 * c.s * 0.92);
      g.globalAlpha = 1;
      g.fillStyle = P.land;
      g.beginPath();
      const L = story.land;
      for (let i = 0; i < L.length; i += 2) {
        if (!project(L[i]!, L[i + 1]!)) continue;
        const [sx, sy, k] = out as [number, number, number];
        if (sx < -20 || sy < -20 || sx > w + 20 || sy > h + 20) continue;
        const r = landR * k;
        g.moveTo(sx + r, sy);
        g.ellipse(sx, sy, r, r * ct, 0, 0, Math.PI * 2);
      }
      g.fill();

      // Heat dots.
      const yi = Math.floor(v.year),
        yf = v.year - yi;
      const cells = story.cells;
      if (screen.current.length !== cells.length * 2) screen.current = new Float32Array(cells.length * 2);
      const scr = screen.current;
      const dotK = Math.max(0.55, Math.min(2.2, c.s * 260));
      const towers: { sx: number; sy: number; k: number; hgt: number }[] = [];
      for (let i = 0; i < cells.length; i++) {
        const cl = cells[i]!;
        scr[2 * i] = -1e4;
        scr[2 * i + 1] = -1e4;
        if (!project(cl.x, cl.y)) continue;
        const [sx, sy, k] = out as [number, number, number];
        if (sx < -30 || sy < -30 || sx > w + 30 || sy > h + 30) continue;
        scr[2 * i] = sx;
        scr[2 * i + 1] = sy;
        const n = cl.n[yi]! * (1 - yf) + (cl.n[Math.min(last, yi + 1)] ?? 0) * yf;
        // Readable at city scale, and sized to the block once the camera comes close.
        const q = Math.sqrt(Math.max(n, 0)) / big;
        const r = Math.max(dotK * (0.5 + 2.6 * q), landR * (0.3 + 1.3 * q)) * k;
        const fill = v.change > 0.5 ? changeColor(cl.n[0]!, cl.n[last]!) : P.overlay;
        let a = v.change > 0.5 ? 0.95 : 0.35 + 0.6 * Math.min(1, Math.sqrt(n) / (big * 0.4));
        if (!cl.top) a *= 1 - 0.85 * v.top;
        if (picked) a *= cl.nta === picked.id ? 1 : 1 - 0.85 * v.pick;
        if (n <= 0 && v.change < 0.5) continue;
        g.globalAlpha = a;
        g.fillStyle = fill;
        g.beginPath();
        g.ellipse(sx, sy, r, r * ct, 0, 0, Math.PI * 2);
        g.fill();
        if (cl.top && v.rise > 0.01) towers.push({ sx, sy, k, hgt: (cl.rise / bigRise) * TALL * h * v.rise * st });
      }
      // Towers for the few blocks that carry the rise, far ones first.
      towers.sort((a, b) => a.sy - b.sy);
      for (const tw of towers) {
        const top = tw.sy - tw.hgt * tw.k;
        const grad = g.createLinearGradient(0, tw.sy, 0, top);
        grad.addColorStop(0, P.change[5]!);
        grad.addColorStop(1, P.change[6]!);
        g.globalAlpha = 0.95;
        g.strokeStyle = grad;
        g.lineWidth = Math.max(1.2, 2.2 * tw.k);
        g.beginPath();
        g.moveTo(tw.sx, tw.sy);
        g.lineTo(tw.sx, top);
        g.stroke();
        g.fillStyle = P.change[6]!;
        g.beginPath();
        g.arc(tw.sx, top, Math.max(1.2, 1.6 * tw.k), 0, Math.PI * 2);
        g.fill();
      }
      if (hot) {
        const i = cells.indexOf(hot.c);
        if (i >= 0 && scr[2 * i]! > -1e3) {
          g.globalAlpha = 1;
          g.strokeStyle = P.selection;
          g.lineWidth = 1.5;
          g.beginPath();
          g.arc(scr[2 * i]!, scr[2 * i + 1]!, 7, 0, Math.PI * 2);
          g.stroke();
        }
      }
      if (moving) raf = requestAnimationFrame(frame);
    };
    kick.current = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };
    kick.current();
    const ro = new ResizeObserver(() => kick.current());
    ro.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [story, target, hot, picked, last]);

  const find = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!story) return;
    const r = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - r.left,
      my = e.clientY - r.top;
    const scr = screen.current;
    let best = -1,
      bd = 14 * 14;
    for (let i = 0; i < story.cells.length; i++) {
      const d = (scr[2 * i]! - mx) ** 2 + (scr[2 * i + 1]! - my) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    setHot(best < 0 ? null : { c: story.cells[best]!, x: mx, y: my });
  };

  const yearShown = story ? story.years[Math.round(yearAt)] : FROM;
  const cityShown = story ? (story.city[Math.round(yearAt)] ?? 0) : 0;
  const lastYear = story?.years[last] ?? 2025;
  const hotName = (c: Cell) => story?.nta.find((n) => n.id === c.nta)?.name;

  return (
    <section aria-label="The rise, step by step" {...stylex.props(x.wrap)}>
      <div {...stylex.props(x.stage)}>
        <canvas
          ref={canvas}
          aria-label="Map of New York City's no-heat complaints by 250 m block"
          role="img"
          onPointerMove={find}
          onPointerDown={find}
          onPointerLeave={() => setHot(null)}
          {...stylex.props(x.canvas)}
        />
        {story ? (
          <div {...stylex.props(x.readout)} aria-live="polite">
            <span {...stylex.props(x.year)}>{yearShown}</span>
            <span {...stylex.props(x.yearN)}>{fmt(cityShown)} no-heat complaints</span>
            <Bars values={story.city} on={Math.round(yearAt)} years={story.years} />
          </div>
        ) : (
          <p {...stylex.props(x.loading)}>
            {story === null ? "The map data isn't available here." : "Loading the map"}
          </p>
        )}
        {hot && story ? (
          <div role="status" {...stylex.props(x.tip)} style={{ left: `${hot.x}px`, top: `${hot.y}px` }}>
            <b>{hotName(hot.c) ?? "This block"}</b>
            <span {...stylex.props(x.tipRow)}>
              {story.years.map((y, i) => (
                <span key={y}>
                  {String(y).slice(2)}: {fmt(hot.c.n[i]!)}
                </span>
              ))}
            </span>
          </div>
        ) : null}
        {story && step >= 2 ? (
          <p {...stylex.props(x.key)}>
            <i {...stylex.props(x.sw)} style={{ backgroundColor: P.change[6] }} /> rose
            <i {...stylex.props(x.sw)} style={{ backgroundColor: P.change[0] }} /> fell, {FROM} to {lastYear}
          </p>
        ) : null}
      </div>

      <ol {...stylex.props(x.steps)}>
        <Step at={0} refs={steps} on={step}>
          <h3 {...stylex.props(x.h)}>{FROM}</h3>
          <p {...stylex.props(x.p)}>
            {story ? fmt(story.city[0]!) : "About 200,000"} calls to 311 about missing heat or hot water.
          </p>
          <p {...stylex.props(x.small)}>Each dot is a 250 m block. Bigger dot, more calls. Tap any dot.</p>
        </Step>
        <Step at={1} refs={steps} on={step} tall>
          <h3 {...stylex.props(x.h)}>Year by year</h3>
          <p {...stylex.props(x.p)}>Keep scrolling. The years play forward.</p>
          <p {...stylex.props(x.small)}>Watch the Bronx and Upper Manhattan swell.</p>
        </Step>
        <Step at={2} refs={steps} on={step}>
          <h3 {...stylex.props(x.h)}>Rose or fell</h3>
          <p {...stylex.props(x.p)}>
            Amber blocks rose from {FROM} to {lastYear}. Violet fell.
          </p>
          <p {...stylex.props(x.small)}>Most of the city rose. Plenty of blocks fell.</p>
        </Step>
        <Step at={3} refs={steps} on={step}>
          <h3 {...stylex.props(x.h)}>A few blocks carry it</h3>
          {story ? (
            <>
              <p {...stylex.props(x.big)}>{Math.round(story.topShare * 100)}% of the rise</p>
              <p {...stylex.props(x.p)}>
                came from {fmt(story.topCount)} blocks, {((story.topCount / story.cells.length) * 100).toFixed(1)}% of
                those with calls.
              </p>
              <p {...stylex.props(x.small)}>Each tower is one of them. Taller, bigger rise.</p>
            </>
          ) : null}
        </Step>
        <Step at={4} refs={steps} on={step}>
          <h3 {...stylex.props(x.h)}>Where they are</h3>
          <p {...stylex.props(x.p)}>The west Bronx, Harlem and Washington Heights.</p>
          <p {...stylex.props(x.small)}>The Bronx has the most calls per home. Manhattan rose fastest, up 72%.</p>
        </Step>
        <Step at={5} refs={steps} on={step}>
          <h3 {...stylex.props(x.h)}>Your neighborhood</h3>
          {story?.nta.length ? (
            <>
              <label {...stylex.props(x.small)} htmlFor="heat-nta">
                Pick one
              </label>
              <select id="heat-nta" value={pick} onChange={(e) => setPick(e.target.value)} {...stylex.props(x.select)}>
                <option value="">Choose a neighborhood</option>
                {story.nta.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name}
                  </option>
                ))}
              </select>
              {picked ? (
                <>
                  <p {...stylex.props(x.big)}>
                    {fmt(picked.a)} → {fmt(picked.z)}
                    {picked.a > 0
                      ? ` (${picked.z >= picked.a ? "+" : ""}${Math.round((picked.z / picked.a - 1) * 100)}%)`
                      : ""}
                  </p>
                  <p {...stylex.props(x.small)}>
                    {FROM} to {lastYear}. {ordinal(picked.rank)} biggest rise of {story.nta.length}.
                  </p>
                  <a href={`/n/${picked.id}`} {...stylex.props(x.link)}>
                    Open {picked.name}
                  </a>
                </>
              ) : null}
            </>
          ) : null}
          <p {...stylex.props(x.small)}>Even there, most buildings had no complaint. Check the building.</p>
          <a href="/" {...stylex.props(x.link)}>
            Look up a building
          </a>
        </Step>
      </ol>
    </section>
  );
}

function Step({
  at,
  refs,
  on,
  tall,
  children,
}: {
  at: number;
  refs: React.RefObject<(HTMLElement | null)[]>;
  on: number;
  tall?: boolean;
  children: React.ReactNode;
}) {
  return (
    <li
      ref={(el) => {
        refs.current[at] = el;
      }}
      {...stylex.props(x.step, tall && x.tall)}
    >
      <div {...stylex.props(x.card, on === at && x.cardOn)}>{children}</div>
    </li>
  );
}

function Bars({ values, years, on }: { values: number[]; years: number[]; on: number }) {
  const max = Math.max(1, ...values);
  return (
    <span {...stylex.props(x.bars)} aria-hidden="true">
      {values.map((v, i) => (
        <span key={years[i]} {...stylex.props(x.barCol)}>
          <i
            {...stylex.props(x.bar, i <= on && x.barPast, i === on && x.barOn)}
            style={{ height: `${Math.round((v / max) * 100)}%` }}
          />
          <span {...stylex.props(x.barY)}>{String(years[i]).slice(2)}</span>
        </span>
      ))}
    </span>
  );
}

const x = stylex.create({
  // Full width of the page: the city is the stage, the steps scroll over it.
  wrap: { position: "relative", marginBlock: space.s6 },
  stage: {
    position: "sticky",
    // Under the page's 62 px header.
    top: "62px",
    height: "calc(100dvh - 62px)",
    zIndex: 0,
    overflow: "hidden",
    backgroundColor: color.void,
  },
  canvas: { display: "block", width: "100%", height: "100%", cursor: "crosshair", touchAction: "pan-y" },
  readout: {
    position: "absolute",
    right: { default: space.s6, [media.phone]: space.s4 },
    top: { default: space.s6, [media.phone]: space.s4 },
    display: "grid",
    justifyItems: "end",
    rowGap: space.s1,
    pointerEvents: "none",
  },
  year: { fontSize: "4rem", fontWeight: t.w600, lineHeight: 1, letterSpacing: t.trackTitle, color: color.fg },
  yearN: { fontSize: t.md, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  loading: { position: "absolute", right: space.s6, top: space.s6, margin: 0, color: color.fg3, fontSize: t.md },
  bars: { display: "flex", alignItems: "flex-end", columnGap: "4px", height: "56px", marginTop: space.s2 },
  barCol: {
    display: "grid",
    gridTemplateRows: "1fr auto",
    height: "100%",
    width: "24px",
    justifyItems: "center",
    rowGap: "2px",
  },
  bar: {
    alignSelf: "end",
    width: "100%",
    backgroundColor: color.rule2,
    transitionProperty: "background-color",
    transitionDuration: motion.fade,
  },
  barPast: { backgroundColor: color.fg3 },
  barOn: { backgroundColor: color.ice },
  barY: { fontSize: t.sm, color: color.fg3 },
  key: {
    position: "absolute",
    right: { default: space.s6, [media.phone]: space.s4 },
    bottom: { default: space.s6, [media.phone]: space.s4 },
    margin: 0,
    display: "flex",
    alignItems: "center",
    columnGap: space.s1,
    paddingBlock: space.s2,
    paddingInline: space.s3,
    backgroundColor: color.panel,
    fontSize: t.sm,
    color: color.fg2,
  },
  sw: { width: "10px", height: "10px", borderRadius: "50%", marginInlineStart: space.s2 },
  tip: {
    position: "absolute",
    transform: `translate(${space.s3}, -50%)`,
    display: "grid",
    rowGap: space.s1,
    paddingBlock: space.s2,
    paddingInline: space.s3,
    pointerEvents: "none",
    backgroundColor: color.panel,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule2,
    fontSize: t.sm,
    color: color.fg,
    whiteSpace: "nowrap",
  },
  tipRow: { display: "flex", columnGap: space.s2, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  // The steps scroll up over the pinned stage, on its left on a wide screen.
  steps: {
    position: "relative",
    zIndex: 1,
    listStyle: "none",
    margin: 0,
    marginTop: "calc(62px - 100dvh)",
    paddingInline: { default: space.s6, [media.phone]: space.s4 },
    pointerEvents: "none",
  },
  step: {
    minHeight: "100dvh",
    display: "flex",
    alignItems: "center",
  },
  tall: { minHeight: "220dvh", alignItems: "flex-start", paddingTop: "40dvh" },
  card: {
    pointerEvents: "auto",
    width: { default: "min(26rem, 34%)", [media.phone]: "100%" },
    display: "grid",
    rowGap: space.s2,
    padding: space.s5,
    color: color.fg2,
    backgroundColor: color.panel,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule,
    opacity: 0.6,
    transitionProperty: "opacity, border-color",
    transitionDuration: motion.sheet,
    alignSelf: { default: "center", [media.phone]: "flex-end" },
    marginBottom: { default: 0, [media.phone]: space.s6 },
  },
  cardOn: { opacity: 1, borderColor: color.ice },
  h: { margin: 0, fontSize: t.xl, fontWeight: t.w600, color: color.fg, lineHeight: 1.15 },
  big: { margin: 0, fontSize: t.xl, fontWeight: t.w600, color: color.fg, fontVariantNumeric: "tabular-nums" },
  p: { margin: 0, fontSize: t.lg, lineHeight: t.lhLede, color: color.fg },
  small: { margin: 0, fontSize: t.md, lineHeight: t.lhLede, color: color.fg3 },
  select: {
    font: "inherit",
    width: "100%",
    maxWidth: "100%",
    fontSize: t.md,
    color: color.fg,
    backgroundColor: color.raise,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule2,
    paddingBlock: space.s2,
    paddingInline: space.s2,
  },
  link: { color: color.ice, fontSize: t.md },
});
