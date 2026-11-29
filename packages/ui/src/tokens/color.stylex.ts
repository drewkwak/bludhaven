// C6: neutral ramp, text, surface, border, focus ring. Graphite surfaces (Nov 29): the stage is lifted
// off black so panels, water, land and the darkest data class sit at distinct, visible steps.
import * as stylex from "@stylexjs/stylex";

export const color = stylex.defineVars({
  void: "#13181e", // water, the space around the city
  panel: "#181d24", // docked panels, one step above the water
  raise: "#222830", // hover, inputs
  rule: "#2c343e", // hairlines: visible where a panel meets the map
  rule2: "#3a4450",
  fg: "#f3f5f7", // 16:1 on panel
  fg2: "#d4dae0", // 12:1 on panel
  fg3: "#aeb7c1", // 8:1 on panel: the faintest text, never thinner than 400
  ice: "#a9dcff", // overlays and the focus ring, nothing else
  instrument: "rgba(19,24,30,0.85)",
  danger: "#f2a29a",
  sun: "#f1d6a0", // direct sunlight in the building 3D view, nothing else
});
