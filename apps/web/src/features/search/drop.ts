// The one look every list under the search box shares (the examples, the address choices, places and
// businesses): a floating pane as wide as the search box, rows with one rounded highlight, quiet
// captions on the rows' text edge. On a phone the list spans the screen under the text field.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";

// Sizes on the space scale: a row's text inset (part.row's), the small gap, and the icon column.
const INSET = `calc(${space.s2} + ${space.s0})`;
const NUDGE = `calc(${space.s1} + ${space.s0})`;

/** The gap kept between a list and the screen's edges. */
const EDGE = 8;
/** Below this width a list spans the screen, as the search row does on a phone (media.phone). */
const PHONE = 900;

/**
 * Where a list goes under the box that asked. The header's box lines the list up with its rounded
 * well; another box (the home guide's) with its own edges. Never wider than the screen, and never
 * taller than the room under the box.
 */
export function dropAt(input: HTMLElement, min = 360): { left: number; top: number; width: number; maxHeight: number } {
  const phone = innerWidth < PHONE;
  const well = input.closest("form")?.parentElement?.closest("header") ? input.closest("form")!.parentElement! : input;
  const r = (phone ? input : well).getBoundingClientRect();
  const width = phone ? innerWidth - 2 * EDGE : Math.min(innerWidth - 2 * EDGE, Math.max(min, r.width));
  const left = phone ? EDGE : Math.max(EDGE, Math.min(r.left, innerWidth - width - EDGE));
  const top = r.bottom + 6;
  return { left, top, width, maxHeight: Math.max(160, innerHeight - top - EDGE) };
}

const enter = stylex.keyframes({
  from: { transform: `translateY(calc(-1 * ${space.s1}))` },
  to: { transform: "none" },
});

export const drop = stylex.create({
  // Nearly opaque, so the words stay crisp over a busy map; the blur keeps it reading as one layer up.
  box: {
    position: "fixed",
    zIndex: 50,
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
