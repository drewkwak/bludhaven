// C6: neutral ramp, text, surface, border, focus ring. Graphite surfaces (Nov 29): the stage is lifted
// off black so panels, water, land and the darkest data class sit at distinct, visible steps.
//
// Light and dark (Dec 2026): every color is a CSS light-dark() pair, light first. The page's
// color-scheme picks one: "light dark" follows the device, and the theme switch pins "light" or
// "dark" on <html> (lib/theme.ts). A browser without light-dark() keeps the dark value.
import * as stylex from "@stylexjs/stylex";

const LD = "@supports (color: light-dark(white, black))";

export const color = stylex.defineVars({
  void: { default: "#13181e", [LD]: "light-dark(#d9e1e9, #13181e)" }, // water, the space around the city
  window: { default: "#0e1115", [LD]: "light-dark(#e7eaee, #0e1115)" }, // behind the panes: the gutter between them and the bar above
  well: { default: "#1c2128", [LD]: "light-dark(#f4f6f8, #1c2128)" }, // a card inside a pane (glance tiles, comparison boxes, inputs)
  panel: { default: "#181d24", [LD]: "light-dark(#ffffff, #181d24)" }, // docked panels, one step above the water
  raise: { default: "#222830", [LD]: "light-dark(#eef1f4, #222830)" }, // hover, inputs
  rule: { default: "#2c343e", [LD]: "light-dark(#e0e4e9, #2c343e)" }, // hairlines: visible where a panel meets the map
  rule2: { default: "#3a4450", [LD]: "light-dark(#c9d0d8, #3a4450)" },
  fg: { default: "#f3f5f7", [LD]: "light-dark(#12161b, #f3f5f7)" }, // 16:1 on panel; light 18:1
  fg2: { default: "#d4dae0", [LD]: "light-dark(#3b4350, #d4dae0)" }, // 12:1 on panel; light 10:1
  fg3: { default: "#aeb7c1", [LD]: "light-dark(#56606c, #aeb7c1)" }, // 8:1 on panel; light 6.4:1 (5.2:1 on window): the faintest text, never thinner than 400
  ice: { default: "#a9dcff", [LD]: "light-dark(#1b68a6, #a9dcff)" }, // overlays and the focus ring, nothing else
  instrument: { default: "rgba(19,24,30,0.85)", [LD]: "light-dark(rgba(255,255,255,0.88), rgba(19,24,30,0.85))" },
  glass: { default: "rgba(22,27,33,0.68)", [LD]: "light-dark(rgba(255,255,255,0.74), rgba(22,27,33,0.68))" }, // panels and chips over the map, blurred
  glassRule: { default: "rgba(255,255,255,0.09)", [LD]: "light-dark(rgba(16,24,40,0.09), rgba(255,255,255,0.09))" },
  edge: { default: "rgba(255,255,255,0.07)", [LD]: "light-dark(rgba(16,24,40,0.08), rgba(255,255,255,0.07))" }, // a card's hairline inside a pane
  edge2: { default: "rgba(255,255,255,0.11)", [LD]: "light-dark(rgba(16,24,40,0.13), rgba(255,255,255,0.11))" },
  select: { default: "#2a3039", [LD]: "light-dark(#e6e9ee, #2a3039)" }, // the chosen row, tab or segment
  solid: { default: "#eef1f4", [LD]: "light-dark(#14181d, #eef1f4)" }, // the one primary button per screen
  onSolid: { default: "#12161a", [LD]: "light-dark(#ffffff, #12161a)" },
  danger: { default: "#f2a29a", [LD]: "light-dark(#b0392d, #f2a29a)" },
  // Verdict tones (ADR 0026): a plain "worse / about normal / better than typical" on every number.
  // Each pairs a text color (9:1 or more on the dark panel, 6:1 or more on the light one) with a faint
  // tint for its pill.
  worse: { default: "#f2a29a", [LD]: "light-dark(#b0392d, #f2a29a)" },
  worseTint: { default: "rgba(242,162,154,0.14)", [LD]: "light-dark(rgba(194,69,58,0.10), rgba(242,162,154,0.14))" },
  // typical and better differ in hue and lightness for every eye: cream and pale green looked alike,
  // most of all to red-green color-blind viewers (QA, street cleaning key, 2026-11-30).
  typical: { default: "#f4cc62", [LD]: "light-dark(#875c00, #f4cc62)" },
  typicalTint: { default: "rgba(244,204,98,0.12)", [LD]: "light-dark(rgba(214,158,20,0.16), rgba(244,204,98,0.12))" },
  better: { default: "#74d9d0", [LD]: "light-dark(#08716a, #74d9d0)" },
  betterTint: { default: "rgba(116,217,208,0.13)", [LD]: "light-dark(rgba(15,133,123,0.11), rgba(116,217,208,0.13))" },
  sun: { default: "#f1d6a0", [LD]: "light-dark(#985f00, #f1d6a0)" }, // direct sunlight in the building 3D view, nothing else
});
