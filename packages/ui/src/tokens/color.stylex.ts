// C6: neutral ramp, text, surface, border, focus ring. Values from the UI plan's dark theme.
import * as stylex from "@stylexjs/stylex";

export const color = stylex.defineVars({
  void: "#05080c", // water, the space around the city
  panel: "#090d12", // docked panels
  raise: "#0e141b", // hover, inputs
  rule: "#1a232e", // hairlines
  rule2: "#263240",
  fg: "#eef1f4", // 17:1 on panel
  fg2: "#c4ccd5", // 12:1 on panel
  fg3: "#9ba6b2", // 7.9:1 on panel: the faintest text, never thinner than 400
  ice: "#a9dcff", // overlays and the focus ring, nothing else
  instrument: "rgba(5,8,12,0.78)",
  danger: "#f2a29a",
});
