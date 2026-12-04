// The theme switch, beside the language link: a sun on a dark page, a moon on a light one. It
// follows the device until pressed; the pick is kept for the next visit (lib/theme).
//
// Both faces are drawn, one over the other, and CSS shows the one for the theme on screen
// (--bh-light, app.css): a page drawn on the server before it knows the device's setting shows
// the right face at once, and the button never changes size.
import * as stylex from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import type { ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { part } from "@bludhaven/ui";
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
 * A round icon button in the shared button look (parts.ts: btn + raised), square at the button's
 * height. `corner`: placed at the end of a page's top bar (the bar is a flex row; it takes the
 * space left). `sx` adds placement only.
 */
export function ThemeSwitch({ sx, corner = false }: { sx?: StyleXStyles; corner?: boolean }) {
  const { scheme, flip } = useThemeSwitch();
  // The hover hint says what a press does, the same words a screen reader hears.
  const label = scheme === "dark" ? m.theme_to_light_label() : m.theme_to_dark_label();
  const face = (icon: ReactNode, on: StyleXStyles) => (
    <svg aria-hidden="true" viewBox="0 0 16 16" {...stylex.props(s.icon, on)}>
      {icon}
    </svg>
  );
  return (
    <button
      type="button"
      onClick={flip}
      aria-label={label}
      title={label}
      {...stylex.props(part.btn, part.raised, s.square, corner && s.corner, sx)}
    >
      {face(SUN, s.onDark)}
      {face(MOON, s.onLight)}
    </button>
  );
}

const s = stylex.create({
  // Icon only: as wide as it is tall, the two faces stacked in one cell.
  square: {
    display: "inline-grid",
    placeItems: "center",
    flexShrink: 0,
    paddingInline: 0,
    width: { default: "32px", [media.noHover]: layout.touch },
    height: { default: "32px", [media.noHover]: layout.touch },
    color: { default: color.fg2, ":hover": color.fg },
  },
  corner: { marginInlineStart: "auto" },
  // The sun on a dark page, the moon on a light one.
  onDark: { opacity: "calc(1 - var(--bh-light))" },
  onLight: { opacity: "var(--bh-light)" },
  icon: {
    gridArea: "1 / 1",
    width: "17px",
    height: "17px",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round",
    strokeLinejoin: "round",
  },
});
