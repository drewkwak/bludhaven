// Plain controls (UI plan, "Visual language"): text buttons with a 1 px underline. A pointer press
// scales to 0.97; Space and Enter do not, because keyboard actions never animate.
import * as stylex from "@stylexjs/stylex";
import type { ButtonHTMLAttributes } from "react";
import { color } from "./tokens/color.stylex";
import { motion } from "./tokens/motion.stylex";
import { layout } from "./tokens/space.stylex";
import { media } from "./tokens/media.stylex";

export function TextButton({ sx, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { sx?: stylex.StyleXStyles }) {
  return <button type="button" {...p} {...stylex.props(s.btn, sx)} />;
}

export function Link({ sx, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { sx?: stylex.StyleXStyles }) {
  return <button type="button" {...p} {...stylex.props(s.btn, s.link, sx)} />;
}

const s = stylex.create({
  btn: {
    borderWidth: 0,
    // An underline, not a box: square ends.
    borderRadius: 0,
    backgroundColor: "transparent",
    paddingBlock: "3px 2px",
    paddingInline: 0,
    minHeight: layout.hit,
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
    borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule2,
    cursor: "pointer",
    transitionProperty: "transform",
    transitionDuration: motion.press,
    transitionTimingFunction: motion.easeOut,
    transform: { default: null, ":active:not(:focus-visible)": `scale(${motion.pressScale})` },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
    outlineOffset: "2px",
    whiteSpace: "nowrap",
  },
  link: {},
});
