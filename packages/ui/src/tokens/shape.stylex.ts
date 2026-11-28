import * as stylex from "@stylexjs/stylex";

/** Radius 0 everywhere. The sheet grab bar and result rings are the only rounded elements. */
export const shape = stylex.defineVars({
  radius: "0px",
  round: "999px",
  border: "1px",
  focus: "1px",
  focusOffset: "2px",
});
