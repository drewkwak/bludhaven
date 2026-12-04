// One highlight per list that slides from row to row as the pointer or keyboard focus moves, so
// moving down a list reads as one thing travelling, not rows flicking on and off (design rule 7).
// Each child of the list is a row. The list spreads `on`, adds `box` to its own styles and renders
// `layer` as its first child; <GlideGroup> does all three.
import * as stylex from "@stylexjs/stylex";
import {
  createElement,
  useCallback,
  useRef,
  type FocusEvent,
  type HTMLAttributes,
  type PointerEvent,
  type ReactNode,
} from "react";
import { color } from "./tokens/color.stylex";
import { motion } from "./tokens/motion.stylex";
import { shape } from "./tokens/shape.stylex";

export function useGlide(as: "div" | "li" = "div", pill = false) {
  const box = useRef<HTMLElement | null>(null);
  const hl = useRef<HTMLElement | null>(null);
  const shown = useRef(false);

  const move = useCallback((row: HTMLElement | null) => {
    const h = hl.current;
    const b = box.current;
    if (!h || !b) return;
    if (!row) {
      h.style.opacity = "0";
      shown.current = false;
      return;
    }
    const br = b.getBoundingClientRect();
    const r = row.getBoundingClientRect();
    // Coming from nowhere it appears in place; from another row it slides there.
    h.style.transitionProperty = shown.current ? "" : "opacity";
    h.style.transform = `translate(${r.left - br.left}px, ${r.top - br.top}px)`;
    h.style.width = `${r.width}px`;
    h.style.height = `${r.height}px`;
    h.style.opacity = "1";
    shown.current = true;
  }, []);

  // The child of the list that holds the target, skipping the highlight itself and disabled rows.
  const rowOf = (t: EventTarget | null): HTMLElement | null => {
    let el = t instanceof Element ? (t as HTMLElement) : null;
    while (el && el.parentElement !== box.current) el = el.parentElement;
    if (!el || el === hl.current || el.matches(":disabled, [aria-disabled=true]")) return null;
    return el;
  };

  const on = {
    ref: (el: HTMLElement | null) => {
      box.current = el;
    },
    onPointerOver: (e: PointerEvent) => {
      if (e.pointerType === "mouse") move(rowOf(e.target));
    },
    onPointerLeave: (e: PointerEvent) => {
      if (e.pointerType === "mouse") move(rowOf(document.activeElement));
    },
    onFocus: (e: FocusEvent) => {
      if ((e.target as Element).matches?.(":focus-visible")) move(rowOf(e.target));
    },
    onBlur: (e: FocusEvent) => {
      if (!box.current?.contains(e.relatedTarget as Node)) move(null);
    },
  };

  const layer = createElement(as, {
    ref: (el: HTMLElement | null) => {
      hl.current = el;
    },
    "aria-hidden": true,
    role: as === "li" ? "presentation" : undefined,
    ...stylex.props(s.hl, pill && s.pill),
  });

  return { on, box: s.box, layer };
}

const s = stylex.create({
  // Its own stacking context, so the highlight sits above the list's background and under its rows.
  box: { position: "relative", isolation: "isolate" },
  hl: {
    position: "absolute",
    top: 0,
    left: 0,
    zIndex: -1,
    width: 0,
    height: 0,
    opacity: 0,
    pointerEvents: "none",
    listStyle: "none",
    borderRadius: shape.radius,
    backgroundColor: color.raise,
    transitionProperty: "transform, width, height, opacity",
    transitionDuration: motion.glide,
    transitionTimingFunction: motion.easeOut,
    willChange: "transform",
  },
  // Capsule rows (segmented lenses, chips): a pill-shaped highlight.
  pill: { borderRadius: shape.round, cornerShape: "round" },
});

/** A group whose children share one sliding highlight: a tab strip, a segmented switch or a list. */
export function GlideGroup({
  as = "div",
  pill = false,
  sx,
  children,
  ...rest
}: Omit<HTMLAttributes<HTMLElement>, "className" | "style"> & {
  as?: "div" | "ul" | "ol";
  pill?: boolean;
  sx?: stylex.StyleXStyles;
  children: ReactNode;
}) {
  const g = useGlide(as === "div" ? "div" : "li", pill);
  return createElement(as, { ...rest, ...g.on, ...stylex.props(g.box, sx) }, g.layer, children);
}
