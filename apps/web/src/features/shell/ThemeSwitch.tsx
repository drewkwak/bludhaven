// The theme switch, beside the language link: "Light" on a dark page, "Dark" on a light one. It
// follows the device until pressed; the pick is kept for the next visit (lib/theme).
import * as stylex from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { useThemeSwitch } from "../../lib/theme";
import { m } from "../../paraglide/messages.js";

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
  const toLight = scheme === "dark";
  return (
    <button
      type="button"
      onClick={flip}
      aria-label={toLight ? m.theme_to_light_label() : m.theme_to_dark_label()}
      {...stylex.props(s.btn, sx)}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true" {...stylex.props(s.icon, (compact || corner) && s.iconBig)}>
        {toLight ? (
          <>
            <circle cx="8" cy="8" r="3" />
            <path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1" />
          </>
        ) : (
          <path d="M13.2 9.6A5.5 5.5 0 0 1 6.4 2.8a5.5 5.5 0 1 0 6.8 6.8Z" />
        )}
      </svg>
      {compact || corner ? null : toLight ? m.theme_light() : m.theme_dark()}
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
    gap: "5px",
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
