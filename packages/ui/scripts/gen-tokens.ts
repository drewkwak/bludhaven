// Generates tokens/data.stylex.ts from palettes.json (C6). Run: bun run tokens
import palettes from "../palettes.json";

const d = palettes.dark;
const lines = [
  "// GENERATED from packages/ui/palettes.json by packages/ui/scripts/gen-tokens.ts. Do not edit.",
  'import * as stylex from "@stylexjs/stylex";',
  "",
  "export const data = stylex.defineVars({",
  ...d.amount.map((c, i) => `  amount${i}: "${c}",`),
  ...d.change.map((c, i) => `  change${i}: "${c}",`),
  ...d.count.map((c, i) => `  count${i}: "${c}",`),
  `  neutral: "${d.neutral}",`,
  `  withinMarginDot: "${d.withinMarginDot}",`,
  `  noData: "${d.noData}",`,
  `  noDataHatch: "${d.noDataHatch}",`,
  `  overlay: "${d.overlay}",`,
  `  lane: "${d.lane}",`,
  `  selection: "${d.selection}",`,
  `  land: "${d.land}",`,
  `  coast: "${d.coast}",`,
  "});",
  "",
];
await Bun.write(new URL("../src/tokens/data.stylex.ts", import.meta.url), lines.join("\n"));
console.log("wrote tokens/data.stylex.ts");
