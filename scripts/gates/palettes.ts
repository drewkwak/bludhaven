// G12 (first half): every ramp in palettes.json is ordered in lightness, and the change ramp is
// symmetric. (Colour-vision simulation joins when the dataviz validator is vendored.)
import palettes from "../../packages/ui/palettes.json";

const L = (h: string) => {
  const n = parseInt(h.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  const y = 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
  return 116 * Math.cbrt(y) - 16;
};
let bad = 0;
for (const [theme, p] of Object.entries(palettes).filter(([k]) => !k.startsWith("$"))) {
  const t = p as Record<string, unknown>;
  for (const ramp of ["amount", "count"]) {
    const ls = (t[ramp] as string[]).map(L);
    const up = ls.every((l, i) => i === 0 || l > ls[i - 1]!);
    const down = ls.every((l, i) => i === 0 || l < ls[i - 1]!);
    if (!up && !down) { bad++; console.log(`${theme}.${ramp}: lightness is not monotonic: ${ls.map((l) => l.toFixed(0)).join(",")}`); }
  }
  // Dark is the shipped theme and must be symmetric; light (ColorBrewer PuOr) is reported only.
  const ch = (t.change as string[]).map(L);
  for (let i = 0; i < 3; i++) {
    const diff = Math.abs(ch[i]! - ch[6 - i]!);
    if (diff > 8) {
      console.log(`${theme}.change: step ${i} and ${6 - i} differ by ${diff.toFixed(1)} L`);
      if (theme === "dark") bad++;
    }
  }
}
if (bad) process.exit(1);
console.log("palettes: ok");
