import * as stylex from "@stylexjs/stylex";

export const type = stylex.defineVars({
  family: '"Hanken","HankenFallback",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif',
  xs: "0.75rem", // 12 px: ids and chart ticks, never prose
  sm: "0.8125rem", // 13 px: captions, meta, legends
  md: "0.875rem", // 14 px: UI body, table cells
  lg: "1rem", // 16 px: ledes, input, headline values
  touchInput: "1rem", // 16 px: phone input, so iOS does not zoom
  xl: "1.375rem", // 22 px: dossier title
  display: "clamp(1.75rem, 1.1rem + 1.5vw, 3rem)", // 28 to 48 px: the home page's lead story headline, the one big type
  w400: "400",
  w500: "500",
  w600: "600",
  lh: "1.45",
  lhTight: "1.2",
  lhLede: "1.55",
  trackTitle: "-0.022em",
  trackBorough: "0.28em",
});
