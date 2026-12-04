// The theme switch, beside the language link: "Light" on a dark page, "Dark" on a light one. It
// follows the device until pressed; the pick is kept for the next visit (lib/theme).
//
// Both faces are drawn, one over the other, and CSS shows the one for the theme on screen
// (--bh-light, app.css): a page drawn on the server before it knows the device's setting shows
// the right face at once, and the button never changes size.
import * as stylex from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import type { ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { useThemeSwitch } from "../../lib/theme";
import { m } from "../../paraglide/messages.js";

const SUN = (
  <>
    <circle cx="8" cy="8" r="3" />
    <path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6" />
    <path d="M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1" />
  </>
);
const MOON = <path d="M13.2 9.6A5.5 5.5 0 0 1 6.4 2.8a5.5 5.5 0 1 0 6.8 6.8Z" />;

/**
 * `compact`: the sun or moon alone, for a crowded top row. `corner`: a round button of its own at the
 * end of a page's top bar (the bar is a flex row; it takes the space left).
 */
export function ThemeSwitch({
  sx,
  compact = false,
  corner = false,
}: {
  sx?: StyleXStyles;
  compact?: boolean;
  corner?: boolean;
}) {
  const { scheme, flip } = useThemeSwitch();
  const bare = compact || corner;
  const face = (icon: ReactNode, word: string, on: StyleXStyles) => (
    <span aria-hidden="true" {...stylex.props(s.face, on)}>
      <svg viewBox="0 0 16 16" {...stylex.props(s.icon, bare && s.iconBig)}>
        {icon}
      </svg>
      {bare ? null : word}
    </span>
  );
  return (
    <button
      type="button"
      onClick={flip}
      aria-label={scheme === "dark" ? m.theme_to_light_label() : m.theme_to_dark_label()}
      {...stylex.props(s.btn, corner && s.corner, sx)}
    >
      <span {...stylex.props(s.stack)}>
        {face(SUN, m.theme_light(), s.onDark)}
        {face(MOON, m.theme_dark(), s.onLight)}
      </span>
    </button>
  );
}

const s = stylex.create({
  // Inherits the chip's look from the caller; a button needs its frame and fill taken off.
  btn: {
    appearance: "none",
    borderWidth: 0,
    backgroundColor: "transparent",
    padding: 0,
    font: "inherit",
    cursor: "pointer",
  },
  corner: {
    marginInlineStart: "auto",
    flexShrink: 0,
    display: "inline-grid",
    placeItems: "center",
    width: "30px",
    height: "30px",
    borderRadius: shape.round,
    color: { default: color.fg2, ":hover": color.fg },
    backgroundColor: { default: color.raise, ":hover": color.select },
    boxShadow: `inset 0 0 0 1px ${color.edge}`,
  },
  stack: { display: "inline-grid", alignItems: "center", justifyItems: "start" },
  face: { gridArea: "1 / 1", display: "inline-flex", alignItems: "center", gap: "5px" },
  // The sun ("Light") on a dark page, the moon ("Dark") on a light one.
  onDark: { opacity: "calc(1 - var(--bh-light))" },
  onLight: { opacity: "var(--bh-light)" },
  iconBig: { width: "18px", height: "18px" },
  icon: {
    width: "1em",
    height: "1em",
    flexShrink: 0,
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round",
    strokeLinejoin: "round",
  },
});
