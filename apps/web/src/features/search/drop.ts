// The one look every list under the search box shares (the examples, the address choices, places and
// businesses): a floating pane as wide as the search box, rows with one rounded highlight, quiet
// captions on the rows' text edge. On a phone the list spans the screen under the text field.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useReducer, type CSSProperties } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";

// Sizes on the space scale: a row's text inset (part.row's), the small gap, and the icon column.
const INSET = `calc(${space.s2} + ${space.s0})`;
const NUDGE = `calc(${space.s1} + ${space.s0})`;

/**
 * Where a list goes under the box that asked: its edges, measured, handed to the pane's styles as
 * custom properties. The header's box lines the list up with its rounded well; another box (the
 * home guide's) with its own edges. The styles keep it on screen, at least `min` wide, never taller
 * than the room under the box, and across the screen on a phone.
 */
/** Marks the bordered well a box's text field sits in, so a list under it lines up with the well. */
export const DROP_WELL = "data-drop-well";

export function dropAt(input: HTMLElement, min: string = layout.dossier): CSSProperties {
  const well = input.closest("form")?.parentElement?.closest("header")
    ? input.closest("form")!.parentElement!
    : (input.closest(`[${DROP_WELL}]`) ?? input);
  const r = well.getBoundingClientRect();
  const own = input.getBoundingClientRect();
  // The pane is position: fixed, placed against the layout viewport. While a phone's keyboard is up,
  // iPhone pans the visible area inside that viewport, and a measured box can then be off from where
  // a fixed one lands by the pan: the list was drawn over the very box being typed in. A fixed probe
  // at the top-left says how far apart the two are right now, so the pane lands under the box either way.
  const [dx, dy] = fixedOffset();
  const vv = typeof visualViewport === "undefined" ? null : visualViewport;
  return {
    "--drop-left": `${r.left - dx}px`,
    "--drop-top": `${r.bottom - dy}px`,
    "--drop-top-phone": `${own.bottom - dy}px`,
    "--drop-width": `${r.width}px`,
    "--drop-min": min,
    // The bottom of what can be seen (above the keyboard), in the pane's own terms.
    "--drop-floor": vv ? `${vv.offsetTop + vv.height}px` : "100dvh",
  } as CSSProperties;
}

let probe: HTMLElement | null = null;
/** Where a fixed element at the viewport's top-left measures: 0, 0 unless the visible area is panned. */
function fixedOffset(): [number, number] {
  if (typeof document === "undefined") return [0, 0];
  if (!probe?.isConnected) {
    probe = document.createElement("div");
    probe.setAttribute("aria-hidden", "true");
    probe.style.cssText = "position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none";
    document.body.appendChild(probe);
  }
  const b = probe.getBoundingClientRect();
  return [b.left, b.top];
}

/**
 * Re-renders an open list as the page under it moves: a scroll anywhere, a resize, or the phone's
 * keyboard sliding up or the visible area panning. The list is measured once per render, so without
 * this it stayed where the box had been when the first letter was typed.
 */
export function useDropTrack(on = true): void {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!on) return;
    let frame = 0;
    const go = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(tick);
    };
    const vv = visualViewport;
    const opts = { capture: true, passive: true } as const;
    addEventListener("scroll", go, opts);
    addEventListener("resize", go);
    vv?.addEventListener("resize", go);
    vv?.addEventListener("scroll", go);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("scroll", go, opts);
      removeEventListener("resize", go);
      vv?.removeEventListener("resize", go);
      vv?.removeEventListener("scroll", go);
    };
  }, [on]);
}

// The pane's box on a wide screen: as wide as the box (at least --drop-min), never past the screen's gutters.
const WIDTH = `min(calc(100vw - 2 * ${space.s2}), max(var(--drop-min), var(--drop-width)))`;

export const drop = stylex.create({
  // Nearly opaque, so the words stay crisp over a busy map; the blur keeps it reading as one layer up.
  box: {
    position: "fixed",
    zIndex: 50,
    left: {
      default: `max(${space.s2}, min(var(--drop-left), calc(100vw - ${space.s2} - ${WIDTH})))`,
      [media.phone]: space.s2,
    },
    top: { default: `calc(var(--drop-top) + ${NUDGE})`, [media.phone]: "var(--drop-top-phone)" },
    width: { default: WIDTH, [media.phone]: `calc(100vw - 2 * ${space.s2})` },
    // Never past the bottom of what can be seen: on a phone with the keyboard up that is the
    // keyboard's top edge, not the screen's, so the last rows are never hidden under the keys.
    maxHeight: {
      default: `calc(var(--drop-floor, 100dvh) - var(--drop-top) - ${NUDGE} - ${space.s2})`,
      [media.phone]: `calc(var(--drop-floor, 100dvh) - var(--drop-top-phone) - ${space.s2})`,
    },
    boxSizing: "border-box",
    display: "flex",
    flexDirection: "column",
    gap: space.s1,
    margin: 0,
    padding: NUDGE,
    overflowY: "auto",
    overscrollBehavior: "contain",
    listStyle: "none",
    // Solid on a phone, where a list covers the page's own words rather than the map.
    backgroundColor: { default: `color-mix(in srgb, ${color.panel} 94%, transparent)`, [media.phone]: color.panel },
    backdropFilter: depth.blur,
    WebkitBackdropFilter: depth.blur,
    borderRadius: shape.radiusMd,
    borderWidth: layout.hairline,
    borderStyle: "solid",
    borderColor: color.glassRule,
    boxShadow: depth.float,
    // No entrance: the list opens from the keyboard (typing, /, ⌘K) and remounts as results arrive,
    // so it appears at once rather than replaying a slide on every keystroke.
  },
  // A section's name, on the same left edge as its rows' text.
  cap: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s3,
    margin: 0,
    minHeight: layout.rowCompact,
    paddingInline: INSET,
    fontSize: t.xs,
    fontWeight: t.w500,
    color: color.fg3,
  },
  /** A caption over rows that start with an icon: its words line up with theirs. */
  capIcon: { paddingInlineStart: `calc(2 * ${INSET} + ${space.s4})` },
  row: {
    display: "flex",
    alignItems: "center",
    gap: INSET,
    minHeight: { default: `calc(${layout.row} + ${space.s1})`, [media.noHover]: layout.touch },
    paddingBlock: NUDGE,
    paddingInline: INSET,
    borderRadius: shape.radius,
    fontSize: t.md,
    color: color.fg2,
    cursor: "pointer",
  },
  on: { backgroundColor: color.select, color: color.fg },
  /** Key hints: only where there is a keyboard to press them. */
  keys: { display: { default: "inline", [media.noHover]: "none" }, fontWeight: t.w400, whiteSpace: "nowrap" },
});
