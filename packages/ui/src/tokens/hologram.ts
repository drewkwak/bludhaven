// C6: the building page's 3D view (ADR 0022). Kept out of palettes.json so the colors ship only in
// the view's own lazy chunk. The lot's building is near-white hidden line on panel-toned faces,
// neighbors dim line on faces of the water's tone, floors with an open violation tinted. In the sun
// view (ADR 0023), walls in direct sun fill with the sun token's tone and sunlit ground is a faint
// plate that shadows cut back to the water.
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
  },
} as const;
