// The one look every list under the search box shares (the examples, the address choices, places and
// businesses): a floating pane as wide as the search box, rows with one rounded highlight, quiet
// captions on the rows' text edge. On a phone the list spans the screen under the text field.
import * as stylex from "@stylexjs/stylex";
import type { CSSProperties } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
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
  return {
    "--drop-left": `${r.left}px`,
    "--drop-top": `${r.bottom}px`,
    "--drop-top-phone": `${own.bottom}px`,
    "--drop-width": `${r.width}px`,
    "--drop-min": min,
  } as CSSProperties;
}

// The pane's box on a wide screen: as wide as the box (at least --drop-min), never past the screen's gutters.
const WIDTH = `min(calc(100vw - 2 * ${space.s2}), max(var(--drop-min), var(--drop-width)))`;

const enter = stylex.keyframes({
  from: { transform: `translateY(calc(-1 * ${space.s1}))` },
  to: { transform: "none" },
});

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
    maxHeight: {
      default: `calc(100dvh - var(--drop-top) - ${NUDGE} - ${space.s2})`,
      [media.phone]: `calc(100dvh - var(--drop-top-phone) - ${space.s2})`,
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
    // Slides in without fading: a list that remounts as results arrive never turns see-through (QA-164).
    animationName: enter,
    animationDuration: motion.tooltip,
    animationTimingFunction: motion.easeOut,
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
