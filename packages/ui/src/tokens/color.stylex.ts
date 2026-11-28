// C6: neutral ramp, text, surface, border, focus ring. Values from the UI plan's dark theme.
import * as stylex from "@stylexjs/stylex";

export const color = stylex.defineVars({
  void: "#05080c", // water, the space around the city
  panel: "#090d12", // docked panels
  raise: "#0e141b", // hover, inputs
  rule: "#1a232e", // hairlines
  rule2: "#263240",
  fg: "#e6ebf0",
  fg2: "#a3afbc",
  fg3: "#7c8896", // 5.4:1 on panel
  ice: "#a9dcff", // overlays and the focus ring, nothing else
  instrument: "rgba(5,8,12,0.78)",
  danger: "#f2a29a",
});
