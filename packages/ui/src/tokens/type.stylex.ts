import * as stylex from "@stylexjs/stylex";

export const type = stylex.defineVars({
  family: '"Inter","InterFallback",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif',
  xs: "0.6875rem", // 11 px, ids only
  sm: "0.75rem", // 12 px: instruments, ticks, captions
  md: "0.8125rem", // 13 px: UI body
  lg: "0.875rem", // 14 px: lede, input
  touchInput: "1rem", // 16 px: phone input, so iOS does not zoom
  xl: "1.25rem", // 20 px: dossier title
  w400: "400",
  w500: "500",
  w600: "600",
  lh: "1.45",
  lhTight: "1.2",
  lhLede: "1.55",
  trackTitle: "-0.022em",
  trackBorough: "0.28em",
});
