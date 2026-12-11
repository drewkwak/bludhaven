// One highlight per list that slides from row to row as the pointer or keyboard focus moves, so
// moving down a list reads as one thing travelling, not rows flicking on and off (design rule 7).
// Each child of the list is a row. The list spreads `on`, adds `box` to its own styles and renders
// `layer` as its first child; <GlideGroup> does all three.
import * as stylex from "@stylexjs/stylex";
import {
  createElement,
  useCallback,
  useEffect,
  useRef,
  type FocusEvent,
  type HTMLAttributes,
  type PointerEvent,
  type ReactNode,
} from "react";
import { color } from "./tokens/color.stylex";
import { motion } from "./tokens/motion.stylex";
import { depth, shape } from "./tokens/shape.stylex";

export function useGlide(as: "div" | "li" = "div", pill = false) {
  const box = useRef<HTMLElement | null>(null);
  const hl = useRef<HTMLElement | null>(null);
  const shown = useRef(false);

  const move = useCallback((row: HTMLElement | null, instant = false) => {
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
    // Coming from nowhere it appears in place; from another row it slides there. Keyboard moves jump:
    // a highlight that trails the focus ring makes fast Tab and arrow presses feel slow.
    let tp = shown.current ? "" : "opacity";
    if (instant) tp = "none";
    h.style.transitionProperty = tp;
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
    // Marks the list for app.css, which leaves its rows out of the press scale (the highlight is their feedback).
    "data-glide": "",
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
      if ((e.target).matches?.(":focus-visible")) move(rowOf(e.target), true);
    },
    onBlur: (e: FocusEvent) => {
      if (!box.current?.contains(e.relatedTarget)) move(null);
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
  // The chosen option's mark: the selected fill with a slight lift, drawn under the option's label.
  chosen: { backgroundColor: color.select, boxShadow: depth.lift, top: 0, left: 0 },
  // Capsule rows (segmented lenses, chips): a pill-shaped highlight.
  pill: { borderRadius: shape.round, cornerShape: "round" },
});

/** A group whose children share one sliding highlight: a tab strip, a segmented switch or a list. */
export function GlideGroup({
  as = "div",
  pill = false,
  slide = false,
  sx,
  children,
  ...rest
}: Omit<HTMLAttributes<HTMLElement>, "className" | "style"> & {
  as?: "div" | "ul" | "ol";
  pill?: boolean;
  /** Also slide the chosen option's mark between options (useSlide), for a switch or tab strip. */
  slide?: boolean;
  sx?: stylex.StyleXStyles;
  children: ReactNode;
}) {
  const g = useGlide(as === "div" ? "div" : "li", pill);
  const c = useSlide(pill);
  const ref = (el: HTMLElement | null) => {
    g.on.ref(el);
    c.ref(el);
  };
  return createElement(as, { ...rest, ...g.on, ref, ...stylex.props(g.box, sx) }, g.layer, slide ? c.mark : null, children);
}

const CHOSEN = '[aria-pressed="true"], [aria-checked="true"], [aria-selected="true"]';

/**
 * A segmented switch or tab strip whose chosen mark slides from option to option, so a change of
 * choice reads as one thing moving rather than one button switching off and another on (design rule 7).
 * The group spreads `ref`, adds `box` to its styles and renders `mark` as its first child; the chosen
 * option itself draws no background. The mark follows whichever direct child is pressed, checked or
 * selected, so it needs no wiring beyond the ARIA state the options already carry.
 */
export function useSlide(pill = true) {
  const box = useRef<HTMLElement | null>(null);
  const mark = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const b = box.current;
    const h = mark.current;
    if (!b || !h) return;
    let shown = false;
    const place = () => {
      const on = [...b.children].find((c) => c !== h && c.matches(CHOSEN)) as HTMLElement | undefined;
      if (!on || !on.offsetWidth) {
        h.style.opacity = "0";
        shown = false;
        return;
      }
      // The first placement lands in place; every later one slides, unless the keyboard moved it.
      const act = document.activeElement;
      const keyed = !!act && b.contains(act) && act.matches(":focus-visible");
      h.style.transitionProperty = shown && !keyed ? "" : "none";
      h.style.transform = `translate(${on.offsetLeft}px, ${on.offsetTop}px)`;
      h.style.width = `${on.offsetWidth}px`;
      h.style.height = `${on.offsetHeight}px`;
      h.style.opacity = "1";
      shown = true;
    };
    place();
    const mo = new MutationObserver(place);
    mo.observe(b, { subtree: true, childList: true, attributeFilter: ["aria-pressed", "aria-checked", "aria-selected"] });
    const ro = new ResizeObserver(place);
    ro.observe(b);
    return () => {
      mo.disconnect();
      ro.disconnect();
    };
  }, []);
  const ref = (el: HTMLElement | null) => {
    box.current = el;
  };
  const layer = createElement("span", {
    ref: (el: HTMLElement | null) => {
      mark.current = el;
    },
    "aria-hidden": true,
    ...stylex.props(s.hl, s.chosen, pill && s.pill),
  });
  return { ref, box: s.box, mark: layer };
}

/** A switch or tab strip whose chosen mark slides between its options (see useSlide). */
export function SlideGroup({
  pill = true,
  sx,
  children,
  ...rest
}: Omit<HTMLAttributes<HTMLElement>, "className" | "style"> & {
  pill?: boolean;
  sx?: stylex.StyleXStyles;
  children: ReactNode;
}) {
  const g = useSlide(pill);
  return createElement("div", { ...rest, ref: g.ref, ...stylex.props(g.box, sx) }, g.mark, children);
}
