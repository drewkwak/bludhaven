// Highlighted rows in lists (a landlord's worst building, a row lit on the map, a hovered row). The tint
// reaches past the text on both sides, so the text keeps its place under untinted rows and never sits flush
// against the tint's edge. Shadows, unlike negative margins, never add a sideways scroll.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";

const bleed = (c: string) => `calc(-1 * ${space.s2}) 0 0 ${c}, ${space.s2} 0 0 ${c}`;

export const hi = stylex.create({
  /** A row marked bad. */
  worse: { backgroundColor: color.worseTint, boxShadow: bleed(color.worseTint) },
  /** A row that is lit: pointed at, or its mark lit on the map. */
  lit: { backgroundColor: color.raise, boxShadow: bleed(color.raise) },
  /** The same, on hover only. */
  hover: {
    backgroundColor: { default: null, ":hover": color.raise },
    boxShadow: { default: null, ":hover": bleed(color.raise) },
  },
});
