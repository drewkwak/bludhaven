import * as stylex from "@stylexjs/stylex";

/**
 * Soft corners (Dec 2026): panes float on the window with rounded corners, controls are rounded
 * boxes or pills, and anything nested sits one step tighter than what holds it.
 */
// Continuous corners where the browser can draw them (corner-shape, app.css): a squircle reads
// tighter than a circular arc of the same radius, so those browsers get radii about 1.5x larger.
const SQ = "@supports (corner-shape: squircle)";

export const shape = stylex.defineVars({
  /** Controls: buttons, inputs, menus, rows that highlight. */
  radius: { default: "8px", [SQ]: "12px" },
  /** Small marks inside a control: swatches, key caps, icon tiles. */
  radiusSm: { default: "6px", [SQ]: "9px" },
  /** Cards inside a pane: glance tiles, comparison boxes, floating map panels. */
  radiusMd: { default: "12px", [SQ]: "18px" },
  /** Panes: the map, the side panels, the sheet. */
  radiusLg: { default: "14px", [SQ]: "22px" },
  /** The phone sheet's top corners. */
  radiusSheet: { default: "20px", [SQ]: "30px" },
  round: "999px",
  /** A segmented track: concentric with its pill tabs (half a 28px tab plus the 4px inset), so a
   * track that wraps to a second row stays a rounded box instead of stretching into an oval. */
  radiusTrack: "18px",
  border: "1px",
  focus: "1px",
  focusOffset: "2px",
  /** The space between panes and around them, where the window shows. */
  gutter: "8px",
});

/**
 * Depth. A pane sits on the window with a hairline edge, a faint top highlight and a soft shadow;
 * glass floats over the map with a blur of what is under it. Each shadow color is a light-dark()
 * pair, light first, like the colors in color.stylex.ts: on light, the edge and the shadow are a
 * cool gray at a third of the strength, and the highlight is white.
 */
const LD = "@supports (color: light-dark(white, black))";

export const depth = stylex.defineVars({
  pane: {
    default: "0 0 0 0.5px rgba(0,0,0,0.5), 0 1px 2px rgba(0,0,0,0.35), 0 12px 32px -8px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.045)",
    [LD]: "0 0 0 0.5px light-dark(rgba(16,24,40,0.10), rgba(0,0,0,0.5)), 0 1px 2px light-dark(rgba(16,24,40,0.06), rgba(0,0,0,0.35)), 0 12px 32px -10px light-dark(rgba(16,24,40,0.14), rgba(0,0,0,0.45)), inset 0 1px 0 light-dark(rgba(255,255,255,0.9), rgba(255,255,255,0.045))",
  },
  card: { default: "inset 0 1px 0 rgba(255,255,255,0.04)", [LD]: "inset 0 1px 0 light-dark(rgba(255,255,255,0.9), rgba(255,255,255,0.04))" },
  float: {
    default: "0 0 0 0.5px rgba(0,0,0,0.45), 0 2px 6px rgba(0,0,0,0.3), 0 10px 24px -6px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,255,255,0.07)",
    [LD]: "0 0 0 0.5px light-dark(rgba(16,24,40,0.10), rgba(0,0,0,0.45)), 0 2px 6px light-dark(rgba(16,24,40,0.07), rgba(0,0,0,0.3)), 0 10px 24px -6px light-dark(rgba(16,24,40,0.16), rgba(0,0,0,0.4)), inset 0 1px 0 light-dark(rgba(255,255,255,0.9), rgba(255,255,255,0.07))",
  },
  lift: {
    default: "0 0 0 0.5px rgba(0,0,0,0.4), 0 1px 2px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.06)",
    [LD]: "0 0 0 0.5px light-dark(rgba(16,24,40,0.10), rgba(0,0,0,0.4)), 0 1px 2px light-dark(rgba(16,24,40,0.08), rgba(0,0,0,0.3)), inset 0 1px 0 light-dark(rgba(255,255,255,0.9), rgba(255,255,255,0.06))",
  },
  blur: "blur(18px) saturate(160%)",
});
