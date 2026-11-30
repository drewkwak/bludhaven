// C6: subway line colors, for the route bullets (a colored circle with the line's letter or number,
// a diamond for express). Hues are the published line-group colors; the bullets are drawn in CSS,
// not copied artwork. Light fills (yellow, L gray) take dark text, the rest white.
import * as stylex from "@stylexjs/stylex";

export const lines = stylex.defineVars({
  ace: "#0062cf", // A C E (and the Rockaway shuttle)
  bdfm: "#eb6800", // B D F M
  g: "#799534", // G
  jz: "#8e5c33", // J Z
  l: "#a7a9ac", // L
  nqrw: "#f6bc26", // N Q R W
  one: "#d82233", // 1 2 3
  four: "#009952", // 4 5 6
  seven: "#9a38a1", // 7
  s: "#7c858c", // the shuttles
  sir: "#08179c", // Staten Island Railway
  onFill: "#ffffff", // the letter on a dark fill
  onLight: "#13181e", // the letter on yellow or L gray
  /** The bullet's size, in the text around it. */
  size: "1.45em",
  /** A bigger bullet beside the live minutes. */
  sizeLg: "1.75em",
});
