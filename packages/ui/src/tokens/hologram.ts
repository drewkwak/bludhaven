// C6: the building page's 3D view (ADR 0022). Kept out of palettes.json so the colors ship only in
// the view's own lazy chunk. The lot's building is near-white hidden line on panel-toned faces,
// neighbors dim line on faces of the water's tone, floors with an open violation tinted. In the sun
// view (ADR 0023), walls in direct sun fill with the sun token's tone and sunlit ground is a faint
// plate that shadows cut back to the water. A planned building (ADR 0025) is a dashed, see-through
// box, and the sun it would take is hatched in the sun's tone.
export const hologram = {
  dark: {
    face: "#1b2129",
    roof: "#222830",
    edge: "#f3f5f7",
    floor: "rgba(212,218,224,0.38)",
    ghostFace: "#13181e",
    ghostRoof: "#161b21",
    ghostEdge: "rgba(122,136,152,0.6)",
    openC: "rgba(242,162,154,0.34)",
    openOther: "rgba(212,218,224,0.16)",
    sunWall: "rgba(241,214,160,0.78)",
    sunGround: "rgba(241,214,160,0.09)",
    planEdge: "rgba(212,218,224,0.55)",
    planFace: "rgba(243,245,247,0.03)",
    planFloor: "rgba(212,218,224,0.16)",
    sunLost: "rgba(241,214,160,0.9)",
  },
  /** On the light theme: ink lines on white faces, neighbors pale gray, the sun a warm amber. */
  light: {
    face: "#ffffff",
    roof: "#f1f3f6",
    edge: "#12161b",
    floor: "rgba(59,67,80,0.34)",
    ghostFace: "#e9edf1",
    ghostRoof: "#f2f4f7",
    ghostEdge: "rgba(86,96,108,0.55)",
    openC: "rgba(194,69,58,0.26)",
    openOther: "rgba(59,67,80,0.12)",
    sunWall: "rgba(236,170,60,0.62)",
    sunGround: "rgba(236,170,60,0.14)",
    planEdge: "rgba(59,67,80,0.6)",
    planFace: "rgba(18,22,27,0.03)",
    planFloor: "rgba(59,67,80,0.16)",
    sunLost: "rgba(200,128,20,0.85)",
  },
  /** The planned building's dashed edge and the lost-sun hatch, in CSS pixels. */
  planDash: [4, 3],
  hatchGap: 5,
  hatchWidth: 1.5,
  /** The same hatch for the day lanes under the stage (CSS). */
  sunLostFill: "repeating-linear-gradient(135deg, light-dark(rgba(200,128,20,0.85), rgba(241,214,160,0.9)) 0 1.5px, transparent 1.5px 5px)",
} as const;
