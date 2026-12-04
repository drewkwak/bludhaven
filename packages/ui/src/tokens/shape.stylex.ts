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
  border: "1px",
  focus: "1px",
  focusOffset: "2px",
  /** The space between panes and around them, where the window shows. */
  gutter: "8px",
});

/**
 * Depth. A pane sits on the window with a hairline edge, a faint top highlight and a soft shadow;
 * glass floats over the map with a blur of what is under it.
 */
export const depth = stylex.defineVars({
  pane: "0 0 0 0.5px rgba(0,0,0,0.5), 0 1px 2px rgba(0,0,0,0.35), 0 12px 32px -8px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.045)",
  card: "inset 0 1px 0 rgba(255,255,255,0.04)",
  float: "0 0 0 0.5px rgba(0,0,0,0.45), 0 2px 6px rgba(0,0,0,0.3), 0 10px 24px -6px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,255,255,0.07)",
  lift: "0 0 0 0.5px rgba(0,0,0,0.4), 0 1px 2px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.06)",
  blur: "blur(18px) saturate(160%)",
});
