// The block views' flat marks (blocks.ts), drawn on one canvas that lies flat over the stage, not
// on the Skyline's tilted plane: each cell is projected through the plane's transform and drawn at
// the screen's own resolution, so the dots stay sharp at any zoom or turn. A canvas on the tilted
// plane is resampled by the browser and goes soft or jagged where the city comes near.
// Ten thousand cells as elements would be too many for a phone, so one canvas holds them all.
import { ink, solid } from "@bludhaven/ui/tokens/ink";
import { useScheme } from "../../lib/theme";
import { MOTION_MS } from "@bludhaven/ui/tokens/motion.stylex";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import { offsetOf } from "../poster/geometry";
import type { Blocks } from "./blocks";
import { projector } from "./tiltHit";

// Light-dark pairs (tokens/ink); the canvas draws the side for the theme on screen.
const P = ink;
/** Kind colors for the signature, in KINDS order: distinct in hue and lightness on the dark ground.
 * Building repairs are pale cream, not lavender, which read as the same as noise's light blue for
 * many color-blind readers. */
export const KIND_COLORS = [P.overlay, P.withinMarginDot, P.change[6]!, P.amount[6]!, P.amount[4]!] as const;
/** Change, as log2 of the ratio, to the diverging ramp: violet fell, amber rose. */
const CHANGE_STOPS = [-1.5, -0.75, -0.25, 0, 0.25, 0.75, 1.5];
export const changeColor = (was: number, n: number) => {
  const r = Math.log2((n + 5) / (was + 5));
  let i = 0;
  while (i < CHANGE_STOPS.length - 1 && r > (CHANGE_STOPS[i]! + CHANGE_STOPS[i + 1]!) / 2) i++;
  return P.change[i]!;
};

export interface Placed {
  x: number;
  y: number;
}

/** Each block's offset on the plane, in the same order as the blocks. */
export function usePlaced(blocks: Blocks | undefined, center: readonly [number, number], zoom: number): Placed[] {
  return useMemo(
    () =>
      (blocks?.blocks ?? []).map((b) => {
        const [x, y] = offsetOf(b.lon, b.lat, center, zoom);
        return { x, y };
      }),
    [blocks, center, zoom],
  );
}

/** What the canvas needs to know about the tilt: the plane element (its live, possibly animating
 * transform is read each paint) and the scene's perspective and origin. */
export interface Stage {
  plane: RefObject<HTMLElement | null>;
  d: number;
  ox: number;
  oy: number;
}

export function BlockMarks({
  blocks,
  placed,
  kindOn,
  hot,
  skip,
  stage,
  paintRef,
  enter,
}: {
  blocks: Blocks;
  placed: Placed[];
  /** The signature: show only this kind (the rest stay faint). */
  kindOn: number | null;
  /** The block under the pointer, ringed. */
  hot: number | null;
  /** The city: how many of the busiest cells are drawn as towers instead. */
  skip: number;
  stage: Stage;
  /** Set to this canvas's paint, so the Skyline repaints it whenever the view turns or zooms. */
  paintRef: { current: (() => void) | null };
  /** Play the marks' entrance: they grow in from their centers, a few at a time. */
  enter: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const scheme = useScheme();
  // When these marks arrived: the entrance plays once per set of marks, not on every hover.
  const born = useMemo(() => performance.now(), [blocks]);
  // Small first, so a big change is never buried under its neighbors.
  const order = useMemo(() => {
    const list = blocks.blocks;
    const size = (i: number) => Math.max(list[i]!.n, list[i]!.was ?? 0);
    return list.map((_, i) => i).sort((a, b) => size(a) - size(b));
  }, [blocks]);

  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const list = blocks.blocks;
    const big =
      blocks.form === "changed"
        ? Math.sqrt(Math.max(1, ...list.map((b) => Math.max(b.n, b.was ?? 0))))
        : Math.sqrt(Math.max(1, ...list.map((b) => b.n)));
    const cityMax = list[skip]?.n ?? list[0]?.n ?? 1;

    const sc = scheme;
    const paint = () => {
      const plane = stage.plane.current;
      if (!plane) return;
      const w = c.clientWidth,
        h = c.clientHeight,
        dpr = window.devicePixelRatio || 1;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      // The plane's transform as it is now, mid-animation included.
      const tf = getComputedStyle(plane).transform;
      const M = new DOMMatrix(tf === "none" ? undefined : tf);
      const at = projector({ transform: "", w, h, d: stage.d, ox: stage.ox, oy: stage.oy }, M);
      // A circle on the plane, seen at a tilt, is an ellipse squashed by the tilt's cosine.
      const squash = Math.max(0.15, Math.hypot(M.m22, M.m21) / Math.max(1e-6, Math.hypot(M.m11, M.m12, M.m13)));
      const t = still || !enter ? Infinity : performance.now() - born - MOTION_MS.city * 0.6;
      const grow = (rank: number) => {
        if (t === Infinity) return 1;
        const local = (t - (rank / list.length) * MOTION_MS.rise) / MOTION_MS.rise;
        if (local <= 0) return 0;
        return local >= 1 ? 1 : 1 - (1 - local) ** 3;
      };
      const dot = (i: number, r: number, fill: string, alpha: number, rank: number) => {
        const p = placed[i]!;
        const [x, y, k] = at(p.x, p.y);
        if (x < -10 || y < -10 || x > w + 10 || y > h + 10) return;
        const rr = r * k * grow(rank);
        if (rr <= 0.05) return;
        g.globalAlpha = alpha;
        g.fillStyle = solid(fill, sc);
        g.beginPath();
        g.ellipse(x, y, rr, rr * squash, 0, 0, Math.PI * 2);
        g.fill();
      };
      if (blocks.form === "changed") {
        order.forEach((i, rank) => {
          const b = list[i]!;
          dot(i, 1.0 + 2.6 * (Math.sqrt(Math.max(b.n, b.was ?? 0)) / big), changeColor(b.was ?? 0, b.n), 1, rank);
        });
      } else if (blocks.form === "signature") {
        list.forEach((b, i) => {
          const on = kindOn === null || kindOn === b.kind;
          // Cars and parking win most cells, so they stay quiet and the rarer kinds show.
          const r = (b.kind === 1 ? 1.2 : 1.8) + 0.5 * (Math.sqrt(b.n) / big);
          dot(i, r, KIND_COLORS[b.kind ?? 0]!, on ? 0.55 + 0.45 * Math.min(1, b.n / 40) : 0.08, i);
        });
      } else {
        const ramp = P.count;
        list.forEach((b, i) => {
          if (i < skip) return;
          const k = Math.sqrt(b.n / cityMax);
          dot(i, 1.7, ramp[Math.min(ramp.length - 1, Math.floor(k * ramp.length))]!, 0.5 + 0.5 * k, list.length - i);
        });
      }
      if (hot !== null && placed[hot]) {
        const [x, y] = at(placed[hot].x, placed[hot].y);
        g.globalAlpha = 1;
        g.strokeStyle = solid(P.selection, sc);
        g.lineWidth = 1.25;
        g.beginPath();
        g.arc(x, y, 6, 0, Math.PI * 2);
        g.stroke();
      }
      return t;
    };

    paintRef.current = () => void paint();
    // Through the entrance (and the city's first tilt) paint every frame; after that, only when
    // the Skyline asks (a drag, a zoom, a resize).
    let raf = 0;
    const until = born + MOTION_MS.city * 0.6 + MOTION_MS.rise * 2 + 100;
    const loop = () => {
      paint();
      if (performance.now() < until) raf = requestAnimationFrame(loop);
    };
    if (enter && !still) loop();
    else paint();
    const ro = new ResizeObserver(() => paint());
    ro.observe(c);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      if (paintRef.current) paintRef.current = null;
    };
  }, [blocks, placed, order, kindOn, hot, skip, stage, paintRef, enter, born, scheme]);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}
    />
  );
}
