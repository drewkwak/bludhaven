import * as stylex from "@stylexjs/stylex";

export const media = stylex.defineConsts({
  phone: "@media (max-width: 899.98px)",
  notPhone: "@media (min-width: 900px)",
  narrow: "@media (max-width: 1239.98px)",
  wide: "@media (min-width: 1440px)",
  hover: "@media (hover: hover) and (pointer: fine)",
  noHover: "@media (hover: none)",
  reduced: "@media (prefers-reduced-motion: reduce)",
  light: "@media (prefers-color-scheme: light)",
});
