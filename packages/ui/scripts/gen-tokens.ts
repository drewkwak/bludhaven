// Generates tokens/data.stylex.ts from palettes.json (C6). Run: bun run tokens
// Each value is a light-dark() pair (light first), resolved by the page's color-scheme; a browser
// without light-dark() keeps the dark value.
import palettes from "../palettes.json";

const d = palettes.dark;
const l = palettes.light;
const v = (light: string, dark: string) => (light === dark ? `"${dark}"` : `{ default: "${dark}", [LD]: "light-dark(${light}, ${dark})" }`);
const lines = [
  "// GENERATED from packages/ui/palettes.json by packages/ui/scripts/gen-tokens.ts. Do not edit.",
  'import * as stylex from "@stylexjs/stylex";',
  "",
  'const LD = "@supports (color: light-dark(white, black))";',
  "",
  "export const data = stylex.defineVars({",
  ...d.amount.map((c, i) => `  amount${i}: ${v(l.amount[i]!, c)},`),
  ...d.change.map((c, i) => `  change${i}: ${v(l.change[i]!, c)},`),
  ...d.count.map((c, i) => `  count${i}: ${v(l.count[i]!, c)},`),
  ...(["neutral", "withinMarginDot", "noData", "noDataHatch", "overlay", "lane", "selection", "land", "coast"] as const).map((k) => `  ${k}: ${v(l[k], d[k])},`),
  "});",
  "",
];
await Bun.write(new URL("../src/tokens/data.stylex.ts", import.meta.url), lines.join("\n"));
console.log("wrote tokens/data.stylex.ts");
