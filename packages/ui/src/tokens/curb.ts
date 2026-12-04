// C6: street cleaning curbs on the map (ADR 0033). Kept out of palettes.json so the colors ship only
// with the map. The same three verdict tones as everywhere else (color.stylex worse, typical,
// better): move the car now, cleaning within hours, free for longer. Light: each tone at least 3:1
// on the light land, cased in white.
export const curbs = {
  dark: {
    /** By CurbState: 0 cleaning now, 1 soon, 2 free. */
    tone: ["#f2a29a", "#f4cc62", "#74d9d0"],
    /** The curb picked: drawn over the rest. */
    picked: "#ffffff",
    casing: "#13181e",
  },
  light: {
    tone: ["#c2453a", "#a87400", "#0f857b"],
    picked: "#12161b",
    casing: "#ffffff",
  },
};
/** The dark curbs, as before the light theme. */
export const curb = curbs.dark;
