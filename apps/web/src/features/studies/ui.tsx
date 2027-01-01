// Shared parts of a study page: the top bar and the styles every study layout uses.
import { part } from "@bludhaven/ui";
import * as stylex from "@stylexjs/stylex";
import { ThemeSwitch } from "../shell/ThemeSwitch";
import { Logo } from "../brand/Logo";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

export function Top({ crumb }: { crumb: string }) {
  return (
    <header {...stylex.props(s.top, part.docTop)}>
      <a href={localHref("/")} {...stylex.props(s.brand)}>
        <Logo />
      </a>
      <a href={localHref("/stories")} {...stylex.props(s.crumb, s.crumbLink)}>
        {m.side_study_crumb()}
      </a>
      <span {...stylex.props(s.crumb)}>{crumb}</span>
      <ThemeSwitch corner />
    </header>
  );
}

const enter = stylex.keyframes({
  from: { opacity: 0, transform: "translateY(6px)" },
  to: { opacity: 1, transform: "none" },
});
const draw = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });
export const s = stylex.create({
  page: {
    height: "100%",
    overflow: "auto",
    backgroundColor: color.void,
    color: color.fg,
    fontVariantNumeric: "tabular-nums",
  },
  top: {
    height: layout.cmd,
    display: "flex",
    alignItems: "center",
    gap: "24px",
    paddingInline: "16px",
    borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule,
    position: "sticky",
    top: 0,
    zIndex: 1,
    backgroundColor: color.instrument,
    backdropFilter: "blur(12px)",
  },
  brand: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    fontWeight: t.w600,
    fontSize: "15px",
    color: color.fg,
    textDecoration: "none",
  },
  crumb: { color: color.fg3, fontSize: t.sm },
  crumbLink: { textDecoration: { default: "none", [media.hover]: { default: "none", ":hover": "underline" } }, color: { default: color.fg3, [media.hover]: { default: color.fg3, ":hover": color.fg } } },
  wide: {
    maxWidth: "1120px",
    marginInline: "auto",
    paddingInline: { default: "32px", [media.phone]: "16px" },
    paddingBlock: { default: "40px 48px", [media.phone]: "32px 48px" },
    display: "flex",
    flexDirection: "column",
    gap: { default: "48px", [media.phone]: "32px" },
  },
  draft: {
    margin: 0,
    alignSelf: "flex-start",
    fontSize: t.sm,
    color: color.ice,
    borderRadius: shape.radius, borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2,
    paddingBlock: "6px",
    paddingInline: "10px",
  },
  hero: {
    display: "grid",
    gridTemplateColumns: { default: "repeat(12, minmax(0,1fr))", [media.phone]: "1fr" },
    columnGap: "32px",
    rowGap: "16px",
    alignItems: "end",
    animationName: enter,
    animationDuration: motion.sheet,
    animationTimingFunction: motion.easeOut,
    animationFillMode: "both",
  },
  heroL: {
    gridColumn: { default: "span 4", [media.phone]: "auto" },
    display: "flex",
    flexDirection: "column",
    gap: "8px",
  },
  heroR: {
    gridColumn: { default: "span 8", [media.phone]: "auto" },
    display: "flex",
    flexDirection: "column",
    gap: "16px",
    paddingBottom: "8px",
  },
  label: {
    margin: 0,
    fontSize: t.xs,
    fontWeight: t.w500,
    "::first-letter": { textTransform: "uppercase" },
    color: color.fg3,
  },
  display: {
    margin: 0,
    fontSize: "clamp(4.5rem, 10vw, 7.5rem)",
    lineHeight: 0.9,
    fontWeight: 300,
    letterSpacing: "-0.05em",
    color: color.fg,
  },
  x: { color: color.fg3 },
  claim: {
    margin: 0,
    fontSize: { default: "1.75rem", [media.phone]: "1.375rem" },
    lineHeight: 1.25,
    fontWeight: t.w500,
    letterSpacing: "-0.02em",
    textWrap: "balance",
  },
  lede: { margin: 0, color: color.fg2, fontSize: t.lg, lineHeight: t.lhLede },
  fig: { margin: 0, display: "flex", flexDirection: "column", gap: "12px" },
  scroll: { overflowX: { default: "visible", [media.phone]: "auto" } },
  chart: { minWidth: { default: 0, [media.phone]: "640px" } },
  cap: { color: color.fg3, fontSize: t.sm, lineHeight: t.lhLede, maxWidth: "90ch" },
  svg: { display: "block", overflow: "visible" },
  rise: {
    animationName: draw,
    animationDuration: motion.sheet,
    animationTimingFunction: motion.easeOut,
    animationFillMode: "both",
  },
  note: { fontSize: t.xs, paintOrder: "stroke", stroke: color.void, strokeWidth: 4, strokeLinejoin: "round" },
  strong: { fontWeight: t.w500 },
  tick: { fontSize: t.xs },
  block: { display: "flex", flexDirection: "column", gap: "12px" },
  cuts: {
    display: "grid",
    gridTemplateColumns: { default: "repeat(4, minmax(0,1fr))", [media.phone]: "repeat(2, minmax(0,1fr))" },
    gap: "32px",
  },
  cut: { display: "flex", flexDirection: "column", gap: "6px" },
  small2: { margin: 0, color: color.fg2, fontSize: t.sm },
  small3: { margin: 0, color: color.fg3, fontSize: t.sm, lineHeight: t.lhLede },
  big: { margin: 0, fontSize: t.lg, fontWeight: t.w500 },
  split: {
    display: "grid",
    gridTemplateColumns: { default: "repeat(12, minmax(0,1fr))", [media.phone]: "1fr" },
    columnGap: "32px",
    rowGap: "16px",
    borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule,
    paddingTop: "32px",
  },
  side: {
    gridColumn: { default: "span 4", [media.phone]: "auto" },
    display: "flex",
    flexDirection: "column",
    gap: "12px",
  },
  main8: { gridColumn: { default: "span 8", [media.phone]: "auto" } },
  stack: { display: "flex", flexDirection: "column", gap: "12px" },
  list: { listStyle: "none", padding: 0, margin: 0 },
  bar: {
    display: "grid",
    gridTemplateColumns: { default: "240px minmax(0,1fr) 56px", [media.phone]: "minmax(0,1fr) 56px" },
    gap: "16px",
    alignItems: "center",
    minHeight: "40px",
    borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule,
    fontSize: t.sm,
  },
  dim: { color: color.fg3 },
  track: { display: { default: "block", [media.phone]: "none" }, height: "8px" },
  fill: { display: "block", height: "100%", backgroundColor: color.fg },
  fillDim: { backgroundColor: color.rule2 },
  num: { textAlign: "right" },
  cols: {
    display: "grid",
    gridTemplateColumns: { default: "repeat(3, minmax(0,1fr))", [media.phone]: "1fr" },
    gap: "32px",
    borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule,
    paddingTop: "32px",
  },
  col: { display: "flex", flexDirection: "column", gap: "12px", alignItems: "flex-start" },
  body: { margin: 0, color: color.fg2, lineHeight: t.lhLede, maxWidth: "60ch" },
  primary: {
    display: "inline-flex",
    alignItems: "center",
    minHeight: "44px",
    paddingInline: "18px",
    backgroundColor: { default: color.fg, [media.hover]: { default: color.fg, ":hover": color.ice } },
    color: color.void,
    fontWeight: t.w500,
    textDecoration: "none",
    transitionProperty: "background-color, scale",
    transitionDuration: motion.press,
    transitionTimingFunction: motion.easeOut,
    scale: { default: null, ":active": motion.pressScale },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
    outlineOffset: "2px",
  },
});
