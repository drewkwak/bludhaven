// The shared parts every page builds from (docs/design-principles.md, rule 15): three buttons, one
// chip, one tab strip, one list row, one input and one card. Pages add layout around them, not new
// looks; a one-off needs its reason written beside it.
import * as stylex from "@stylexjs/stylex";
import { color } from "./tokens/color.stylex";
import { motion } from "./tokens/motion.stylex";
import { depth, shape } from "./tokens/shape.stylex";
import { layout } from "./tokens/space.stylex";
import { media } from "./tokens/media.stylex";
import { type as t } from "./tokens/type.stylex";

const TOUCH = media.noHover;

export const part = stylex.create({
  /** Every button: a capsule that reacts on hover and press, a thumb tall on touch screens. */
  btn: {
    appearance: "none",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "6px",
    minHeight: { default: "32px", [TOUCH]: layout.touch },
    paddingBlock: 0,
    paddingInline: "14px",
    borderRadius: shape.round,
    cornerShape: "round",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: "transparent",
    fontFamily: "inherit",
    fontSize: t.sm,
    fontWeight: t.w500,
    lineHeight: 1,
    whiteSpace: "nowrap",
    textDecoration: "none",
    cursor: "pointer",
    transitionProperty: "background-color, scale",
    transitionDuration: motion.press,
    transitionTimingFunction: motion.easeOut,
    scale: { default: null, ":active:not(:focus-visible)": motion.pressScale },
    outline: { default: null, ":focus-visible": `${shape.focus} solid ${color.ice}` },
    outlineOffset: shape.focusOffset,
  },
  /** The one main action on a screen. */
  solid: {
    backgroundColor: { default: color.solid, [media.hover]: { default: color.solid, ":hover": color.fg } },
    color: color.onSolid,
    fontWeight: t.w600,
  },
  /** Every other action. */
  raised: {
    backgroundColor: { default: color.raise, [media.hover]: { default: color.raise, ":hover": color.select } },
    color: color.fg,
    borderColor: color.edge2,
    boxShadow: depth.lift,
  },
  /** Minor actions (Skip, Hide, Clear): no fill until hovered. */
  quiet: {
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
  },

  /** A choice you can turn on and off (map layers, filters). */
  chip: {
    backgroundColor: { default: color.raise, [media.hover]: { default: color.raise, ":hover": color.select } },
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
    borderColor: color.edge2,
  },
  /** Chips that float over the map are glass. */
  chipGlass: {
    backgroundColor: { default: color.glass, [media.hover]: { default: color.glass, ":hover": color.select } },
    backdropFilter: depth.blur,
    WebkitBackdropFilter: depth.blur,
    borderColor: color.glassRule,
    boxShadow: depth.float,
  },
  /** Chosen: a chip, a tab or a row that is on. */
  on: {
    backgroundColor: { default: color.select, [media.hover]: { default: color.select, ":hover": color.select } },
    color: { default: color.fg, [media.hover]: { default: color.fg, ":hover": color.fg } },
    boxShadow: depth.lift,
  },

  /** A tab strip: a sunken capsule track with capsule tabs (pair with useGlide("div", true)). */
  track: {
    display: "inline-flex",
    flexWrap: "wrap",
    gap: "2px",
    padding: "4px",
    borderRadius: shape.radiusTrack,
    cornerShape: "round",
    backgroundColor: color.window,
    boxShadow: `inset 0 0 0 1px ${color.edge}`,
  },
  tab: {
    appearance: "none",
    position: "relative",
    // Drawn 36 px tall on touch, not a full thumb: a short label ("Now") in a 44 px capsule bulges into
    // an oval. The track adds 4 px around it, and app.css grows every control's tap area to 44 px.
    minHeight: { default: "28px", [TOUCH]: "36px" },
    paddingBlock: 0,
    paddingInline: "12px",
    borderWidth: 0,
    borderRadius: shape.round,
    cornerShape: "round",
    backgroundColor: "transparent",
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
    fontFamily: "inherit",
    fontSize: t.sm,
    fontWeight: t.w500,
    whiteSpace: "nowrap",
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `${shape.focus} solid ${color.ice}` },
  },

  /** A list row: text on the column's edge, its highlight (useGlide) reaching 10 px past it. */
  rows: { display: "grid", gap: "2px", marginInline: "-10px" },
  row: {
    position: "relative",
    display: "flex",
    alignItems: "center",
    gap: "10px",
    minHeight: { default: "36px", [TOUCH]: layout.touch },
    paddingBlock: "6px",
    paddingInline: "10px",
    borderRadius: shape.radius,
    backgroundColor: "transparent",
    color: color.fg2,
    textAlign: "start",
    textDecoration: "none",
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `${shape.focus} solid ${color.ice}` },
  },

  /** The one text field. */
  input: {
    minHeight: { default: "36px", [TOUCH]: layout.touch },
    paddingInline: "12px",
    borderRadius: shape.radius,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: { default: color.edge2, ":focus": color.fg3 },
    backgroundColor: color.well,
    color: color.fg,
    fontFamily: "inherit",
    fontSize: { default: t.md, [TOUCH]: t.touchInput },
    outline: "none",
    "::placeholder": { color: color.fg3 },
  },

  /** A card inside a pane. */
  card: {
    padding: "12px",
    borderRadius: shape.radiusMd,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.edge,
    backgroundColor: color.well,
    boxShadow: depth.card,
  },

  /** A document page (study, catalog, privacy): the window behind, its bar on the window with no
   * rule, and the text on one floating pane a gutter in from every side. Edge to edge on a phone. */
  // At least the window's height, and taller with its text: the document scrolls (data-scroll="page"
  // on the page's root), so Back on a phone lands where you were. Never sideways: the document clips
  // (app.css), not this box, whose clip made the sticky bar inside it shake on an iPhone.
  docPage: { minHeight: "100%", backgroundColor: color.window, color: color.fg },
  docTop: {
    position: "sticky",
    top: 0,
    zIndex: 1,
    backgroundColor: color.window,
    borderBottomWidth: 0,
    backdropFilter: "none",
  },
  doc: {
    boxSizing: "border-box",
    width: { default: `calc(100% - 2 * ${shape.gutter})`, [media.phone]: "100%" },
    marginBlock: { default: `0 ${shape.gutter}`, [media.phone]: 0 },
    backgroundColor: color.panel,
    borderRadius: { default: shape.radiusLg, [media.phone]: 0 },
    boxShadow: { default: depth.pane, [media.phone]: null },
  },
});
