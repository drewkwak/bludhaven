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
  /** Every page's top bar. A phone's holds one touch row (44 px) with 8 px above and below, so its
   * search box and buttons never touch the bar's edges when the page scrolls under it. */
  cmd: { default: "62px", "@media (max-width: 899.98px)": "60px" },
  /** The map workspace's bar: tall enough for the search box with its row of chips and even padding. */
  cmdMap: "80px",
  /** The logo's distance from the window's top and left edges, the same on every page, so it never
   * shifts when moving between the home page, the map and the report pages. */
  logoInset: "16px",
  /** The logo's top edge: centred in the top bar (the 30 px logo in its 62 px, or a phone's 60 px). */
  logoTop: { default: "16px", "@media (max-width: 899.98px)": "15px" },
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
