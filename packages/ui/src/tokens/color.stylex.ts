// C6: neutral ramp, text, surface, border, focus ring. Graphite surfaces (Nov 29): the stage is lifted
// off black so panels, water, land and the darkest data class sit at distinct, visible steps.
import * as stylex from "@stylexjs/stylex";

export const color = stylex.defineVars({
  void: "#13181e", // water, the space around the city
  window: "#0e1115", // behind the panes: the gutter between them and the bar above
  well: "#1c2128", // a card inside a pane (glance tiles, comparison boxes, inputs)
  panel: "#181d24", // docked panels, one step above the water
  raise: "#222830", // hover, inputs
  rule: "#2c343e", // hairlines: visible where a panel meets the map
  rule2: "#3a4450",
  fg: "#f3f5f7", // 16:1 on panel
  fg2: "#d4dae0", // 12:1 on panel
  fg3: "#aeb7c1", // 8:1 on panel: the faintest text, never thinner than 400
  ice: "#a9dcff", // overlays and the focus ring, nothing else
  instrument: "rgba(19,24,30,0.85)",
  glass: "rgba(22,27,33,0.68)", // panels and chips over the map, blurred
  glassRule: "rgba(255,255,255,0.09)",
  edge: "rgba(255,255,255,0.07)", // a card's hairline inside a pane
  edge2: "rgba(255,255,255,0.11)",
  select: "#2a3039", // the chosen row, tab or segment
  solid: "#eef1f4", // the one primary button per screen
  onSolid: "#12161a",
  danger: "#f2a29a",
  // Verdict tones (ADR 0026): a plain "worse / about normal / better than typical" on every number.
  // Each pairs a text color (9:1 or more on panel) with a faint tint for its pill.
  worse: "#f2a29a",
  worseTint: "rgba(242,162,154,0.14)",
  // typical and better differ in hue and lightness for every eye: cream and pale green looked alike,
  // most of all to red-green color-blind viewers (QA, street cleaning key, 2026-11-30).
  typical: "#f4cc62",
  typicalTint: "rgba(244,204,98,0.12)",
  better: "#74d9d0",
  betterTint: "rgba(116,217,208,0.13)",
  sun: "#f1d6a0", // direct sunlight in the building 3D view, nothing else
});
