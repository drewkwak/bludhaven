import * as stylex from "@stylexjs/stylex";

/** 4 px base scale. */
export const space = stylex.defineVars({
  s0: "2px",
  s1: "4px",
  s2: "8px",
  s3: "12px",
  s4: "16px",
  s5: "20px",
  s6: "24px",
  s8: "32px",
});

/** Named layout sizes from the UI plan. */
export const layout = stylex.defineVars({
  cmd: "62px",
  /** The map workspace's bar: tall enough for the search box with its row of chips and even padding. */
  cmdMap: "80px",
  rail: "256px",
  railNarrow: "232px",
  /** The rail when hidden: a strip just wide enough for its show button. */
  railShut: "44px",
  dossier: "368px",
  dossierNarrow: "332px",
  strip: "44px",
  stripTouch: "44px",
  lanes0: "128px",
  lanes: "184px",
  legend: "52px",
  laneNames: "172px",
  laneVals: "92px",
  sheetPeek: "max(32dvh, 11rem)",
  sheetFull: "88dvh",
  row: "36px",
  rowCompact: "28px",
  hit: "24px",
  touch: "44px",
  spark: "60px",
  sparkH: "16px",
  hairline: "1px",
});
