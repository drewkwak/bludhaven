// G2's token rule: no raw colors or durations outside packages/ui (tokens and palettes.json).
// Pixel sizes are tracked but not yet failing: the layout tokens cover the named sizes, and the
// remaining small paddings are listed so they can move into tokens over time.
import { Glob } from "bun";

const roots = ["apps/web/src", "packages/map/src", "packages/charts/src"];
const HEX = /(["'`])#[0-9a-fA-F]{3,8}\1|:\s*#[0-9a-fA-F]{3,8}\b/;
const RGBA = /rgba?\(\s*\d/;
const MS = /["'`]\d+ms["'`]|transition(Duration)?:\s*["'`]\d/;
const ALLOW = /tokens-allow/; // an explicit, reviewed exception on that line

let bad = 0;
for (const root of roots)
  for await (const f of new Glob(`${root}/**/*.{ts,tsx,css}`).scan(".")) {
    if (f.endsWith(".gen.ts")) continue;
    const lines = (await Bun.file(f).text()).split("\n");
    lines.forEach((l, i) => {
      if (ALLOW.test(l) || /^\s*(\/\/|\*)/.test(l)) return;
      if (HEX.test(l) || RGBA.test(l) || MS.test(l)) {
        console.log(`${f}:${i + 1}: raw color or duration outside the tokens: ${l.trim().slice(0, 120)}`);
        bad++;
      }
    });
  }
if (bad) {
  console.log(`\n${bad} raw values. Use packages/ui tokens or palettes.json.`);
  process.exit(1);
}
console.log("tokens: ok");
