// The street map on a building page, movable, as any map is expected to be. The page
// draws the block as one picture; the first drag, wheel, pinch or double-click swaps in a picture of
// twice the width and height around the same lot, shown at twice the size so nothing jumps, so there
// is room to move and to zoom out. A mouse drags and its wheel zooms; on a touch screen one finger
// still scrolls the page and two fingers move and zoom the map, so the map never traps the page.
// Recenter puts it back.
import { useEffect, useRef, useState, type RefObject } from "react";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { clampView, coverSize, WIDE, ZOOM_STEP, zoomAbout, type View } from "./panView";
import { m } from "../../../paraglide/messages.js";

export function PanMap({
  src,
  wide,
  alt,
  active,
  img,
  onError,
  zoom,
}: {
  src: string;
  wide: string;
  alt: string;
  active: boolean;
  img: RefObject<HTMLImageElement | null>;
  onError: () => void;
  /** The page's + and − buttons: each new `n` zooms by `by` on the middle of the map. */
  zoom?: { n: number; by: number };
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  // Which picture is up, and the view of it: the page's own picture sits still until the first move.
  const [big, setBig] = useState(false);
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const home: View = { x: 0, y: 0, k: big ? WIDE : 1 };
  const moved = big && (Math.abs(view.x) > 1 || Math.abs(view.y) > 1 || Math.abs(view.k - WIDE) > 0.01);
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const last = useRef<{ x: number; y: number; d: number } | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Leaving the plan (3D, Sunlight) and coming back starts from the lot again.
  useEffect(() => {
    if (!active && big) setView({ x: 0, y: 0, k: WIDE });
  }, [active, big]);

  const apply = (f: (v: View) => View) => {
    if (!size) return;
    // The first move brings in the wide picture, at the scale that matches what was on screen.
    const base = big ? view : { x: 0, y: 0, k: WIDE };
    if (!big) setBig(true);
    setView(clampView(f(base), size.w, size.h));
  };
  useEffect(() => {
    if (zoom?.n && active) apply((v) => zoomAbout(v, zoom.by, 0, 0));
  }, [zoom?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  const local = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 };
  };

  // The wheel zooms; it needs a listener that may cancel the page's scroll.
  useEffect(() => {
    const el = box.current;
    if (!el || !active) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = local(e);
      apply((v) => zoomAbout(v, Math.exp(-e.deltaY * 0.002), p.x, p.y));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });

  const centroid = () => {
    const ps = [...ptrs.current.values()];
    const x = ps.reduce((a, p) => a + p.x, 0) / ps.length,
      y = ps.reduce((a, p) => a + p.y, 0) / ps.length;
    const d = ps.length > 1 ? Math.hypot(ps[0]!.x - ps[1]!.x, ps[0]!.y - ps[1]!.y) : 0;
    return { x, y, d };
  };
  // A touch moves the map only with two fingers; one finger is the page's scroll.
  const driving = (e: React.PointerEvent) => e.pointerType !== "touch" || ptrs.current.size >= 2;
  const down = (e: React.PointerEvent) => {
    if (!active || (e.pointerType === "mouse" && e.button !== 0)) return;
    ptrs.current.set(e.pointerId, local(e));
    if (driving(e)) {
      box.current?.setPointerCapture(e.pointerId);
      last.current = centroid();
    }
  };
  const move = (e: React.PointerEvent) => {
    if (!ptrs.current.has(e.pointerId)) return;
    ptrs.current.set(e.pointerId, local(e));
    if (!driving(e) || !last.current) return;
    const c = centroid(),
      l = last.current;
    last.current = c;
    apply((v) => {
      const panned = { ...v, x: v.x + c.x - l.x, y: v.y + c.y - l.y };
      return l.d && c.d ? zoomAbout(panned, c.d / l.d, c.x, c.y) : panned;
    });
  };
  const up = (e: React.PointerEvent) => {
    ptrs.current.delete(e.pointerId);
    last.current = ptrs.current.size && driving(e) ? centroid() : null;
  };
  const key = (e: React.KeyboardEvent) => {
    const step = 60;
    const by: Record<string, (v: View) => View> = {
      ArrowLeft: (v) => ({ ...v, x: v.x + step }),
      ArrowRight: (v) => ({ ...v, x: v.x - step }),
      ArrowUp: (v) => ({ ...v, y: v.y + step }),
      ArrowDown: (v) => ({ ...v, y: v.y - step }),
      "+": (v) => zoomAbout(v, ZOOM_STEP, 0, 0),
      "=": (v) => zoomAbout(v, ZOOM_STEP, 0, 0),
      "-": (v) => zoomAbout(v, 1 / ZOOM_STEP, 0, 0),
    };
    const f = by[e.key];
    if (!f) return;
    e.preventDefault();
    apply(f);
  };

  const { cw, ch } = size ? coverSize(size.w, size.h) : { cw: 0, ch: 0 };
  const v = big ? view : home;
  // Before the box is measured, the picture covers it the plain way (the server's first paint).
  const place = size
    ? {
        width: `${cw}px`,
        height: `${ch}px`,
        left: `${(size.w - cw) / 2}px`,
        top: `${(size.h - ch) / 2}px`,
        transform: `translate(${v.x}px, ${v.y}px) scale(${v.k})`,
      }
    : undefined;
  return (
    <div
      ref={box}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onDoubleClick={(e) => {
        if (!active) return;
        const p = local(e);
        apply((x) => zoomAbout(x, 2, p.x, p.y));
      }}
      onKeyDown={active ? key : undefined}
      tabIndex={active ? 0 : -1}
      aria-label={
        active ? m.bld_panmap_aria({ alt }) : undefined
      }
      {...stylex.props(s.box, active && s.on)}
    >
      <img
        ref={img}
        src={big ? wide : src}
        onError={onError}
        alt={alt}
        draggable={false}
        decoding="async"
        fetchPriority="high"
        style={place}
        {...stylex.props(s.img, !size && s.cover)}
      />
      {active && moved ? (
        <button
          type="button"
          onClick={() => setView({ x: 0, y: 0, k: WIDE })}
          onPointerDown={(e) => e.stopPropagation()}
          {...stylex.props(s.recenter)}
        >
          {m.bld_map_recenter()}
        </button>
      ) : null}
    </div>
  );
}

const s = stylex.create({
  box: { position: "absolute", inset: 0, overflow: "hidden" },
  on: {
    cursor: { default: "grab", ":active": "grabbing" },
    touchAction: "pan-y",
    outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` },
    outlineOffset: "-2px",
  },
  img: {
    position: "absolute",
    display: "block",
    maxWidth: "none",
    color: "transparent",
    userSelect: "none",
    transformOrigin: "50% 50%",
  },
  cover: { inset: 0, width: "100%", height: "100%", objectFit: "cover" },
  recenter: { boxShadow: depth.lift,
    position: "absolute",
    left: space.s3,
    bottom: space.s3,
    appearance: "none",
    borderRadius: shape.round, cornerShape: "round", borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.edge2,
    backgroundColor: { default: color.instrument, [media.hover]: { default: color.instrument, ":hover": color.raise } },
    color: color.fg2,
    fontSize: t.sm,
    paddingBlock: space.s1,
    paddingInline: space.s3,
    cursor: "pointer",
    outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` },
  },
});
