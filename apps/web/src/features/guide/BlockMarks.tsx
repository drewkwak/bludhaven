// The block views' flat marks (blocks.ts), drawn on one canvas that lies on the Skyline's tilted
// plane: ten thousand cells as elements would be too many for a phone. The canvas covers the
// cells' extent in plane pixels, at a resolution that stays sharp when the city is zoomed in.
import palettes from "@bludhaven/ui/palettes.json";
import { useEffect, useMemo, useRef } from "react";
import { offsetOf } from "../poster/geometry";
import type { Blocks } from "./blocks";

const P = palettes.dark;
/** Kind colors for the signature, in KINDS order: distinct in hue and lightness on the dark ground. */
export const KIND_COLORS = [P.overlay, P.withinMarginDot, P.change[6]!, P.change[0]!, P.amount[4]!] as const;
/** Change, as log2 of the ratio, to the diverging ramp: violet fell, amber rose. */
const CHANGE_STOPS = [-1.5, -0.75, -0.25, 0, 0.25, 0.75, 1.5];
export const changeColor = (was: number, n: number) => {
  const r = Math.log2((n + 5) / (was + 5));
  let i = 0;
  while (i < CHANGE_STOPS.length - 1 && r > (CHANGE_STOPS[i]! + CHANGE_STOPS[i + 1]!) / 2) i++;
  return P.change[i]!;
};
/** Plane pixels around the cells, so a ring at the edge isn't cut. */
const PAD = 8;
/** Backing pixels per plane pixel: the plane zooms in to 2.4×. Capped so the canvas stays small. */
const MAX_BACKING = 9_000_000;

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

export function BlockMarks({
  blocks,
  placed,
  kindOn,
  hot,
  skip,
  className,
}: {
  blocks: Blocks;
  placed: Placed[];
  /** The signature: show only this kind (the rest stay faint). */
  kindOn: number | null;
  /** The block under the pointer, ringed. */
  hot: number | null;
  /** The city: how many of the busiest cells are drawn as towers instead. */
  skip: number;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const box = useMemo(() => {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const p of placed) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
    if (!placed.length) return { x0: 0, y0: 0, w: 1, h: 1 };
    return { x0: x0 - PAD, y0: y0 - PAD, w: x1 - x0 + 2 * PAD, h: y1 - y0 + 2 * PAD };
  }, [placed]);

  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    const k = Math.min(3 * (window.devicePixelRatio || 1), Math.sqrt(MAX_BACKING / (box.w * box.h)));
    c.width = Math.ceil(box.w * k);
    c.height = Math.ceil(box.h * k);
    g.setTransform(k, 0, 0, k, -box.x0 * k, -box.y0 * k);
    g.clearRect(box.x0, box.y0, box.w, box.h);
    const list = blocks.blocks;
    const dot = (i: number, r: number, fill: string, alpha = 1) => {
      g.globalAlpha = alpha;
      g.fillStyle = fill;
      g.beginPath();
      g.arc(placed[i]!.x, placed[i]!.y, r, 0, Math.PI * 2);
      g.fill();
    };
    if (blocks.form === "changed") {
      const big = Math.sqrt(Math.max(1, ...list.map((b) => Math.max(b.n, b.was ?? 0))));
      // Small first, so a big change is never buried under its neighbors.
      const order = list
        .map((_, i) => i)
        .sort((a, b) => Math.max(list[a]!.n, list[a]!.was ?? 0) - Math.max(list[b]!.n, list[b]!.was ?? 0));
      for (const i of order) {
        const b = list[i]!;
        dot(i, 1.0 + 2.6 * (Math.sqrt(Math.max(b.n, b.was ?? 0)) / big), changeColor(b.was ?? 0, b.n));
      }
    } else if (blocks.form === "signature") {
      const big = Math.sqrt(Math.max(1, ...list.map((b) => b.n)));
      list.forEach((b, i) => {
        const on = kindOn === null || kindOn === b.kind;
        // Cars and parking win most cells, so they stay quiet and the rarer kinds show.
        const r = (b.kind === 1 ? 1.2 : 1.8) + 0.5 * (Math.sqrt(b.n) / big);
        dot(i, r, KIND_COLORS[b.kind ?? 0]!, on ? 0.55 + 0.45 * Math.min(1, b.n / 40) : 0.08);
      });
    } else {
      const max = list[skip]?.n ?? list[0]?.n ?? 1;
      const ramp = P.count;
      list.forEach((b, i) => {
        if (i < skip) return;
        const t = Math.sqrt(b.n / max);
        g.globalAlpha = 0.5 + 0.5 * t;
        g.fillStyle = ramp[Math.min(ramp.length - 1, Math.floor(t * ramp.length))]!;
        g.fillRect(placed[i]!.x - 1.6, placed[i]!.y - 1.6, 3.2, 3.2);
      });
    }
    if (hot !== null && placed[hot]) {
      g.globalAlpha = 1;
      g.strokeStyle = P.selection;
      g.lineWidth = 1;
      g.beginPath();
      g.arc(placed[hot].x, placed[hot].y, 5, 0, Math.PI * 2);
      g.stroke();
    }
  }, [blocks, placed, box, kindOn, hot, skip]);

  return (
    <canvas
      ref={ref}
      data-mark=""
      className={className}
      style={{
        position: "absolute",
        left: `calc(50% + ${box.x0}px)`,
        top: `calc(50% + ${box.y0}px)`,
        width: `${box.w}px`,
        height: `${box.h}px`,
      }}
    />
  );
}
