import { expect, test } from "bun:test";
import { offences } from "./voice";

const who = "And" + "rew";
const persona = "Kar" + "en";

test("a comment that cites a person fails", () => {
  expect(offences("apps/web/src/x.ts", `// Tabs on one row (${who}, Nov 30).`)).toHaveLength(1);
  expect(offences("docs/adr/0001.md", `A first-time visitor (${persona}, round 4) met 35 controls.`)).toHaveLength(1);
});

test("a reason in product terms passes, and so do generated files and words that only contain a name", () => {
  expect(offences("apps/web/src/x.ts", "// Tabs stay on one row at laptop widths.")).toEqual([]);
  expect(offences("packages/catalog/src/tier2.index.gen.json", `{"name":"${who} Street Garden"}`)).toEqual([]);
  expect(offences("apps/web/src/x.ts", `const ${who.toLowerCase()}s = 1; // St. ${who}s Place`)).toEqual([]);
});
