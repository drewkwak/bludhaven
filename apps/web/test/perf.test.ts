// The performance pieces that are plain code: the client's manifest shape check (which replaced
// Effect's decoder in the browser) and the static-import scan the first-view budget (G15) walks.
import { expect, test } from "bun:test";
import { asDataset } from "../src/lib/data";
import { staticImports } from "../../../scripts/gates/imports";

test("asDataset passes a manifest through and rejects anything else", () => {
  const m = { schema_version: 1, dataset: "hpd", version: "v", cubes: {} };
  expect(asDataset(m)).toBe(m as never);
  for (const bad of [null, "x", {}, { dataset: "hpd" }, { dataset: 1, cubes: {} }, { dataset: "hpd", cubes: null }]) expect(() => asDataset(bad)).toThrow();
});

test("staticImports finds static chunk imports and skips dynamic ones", () => {
  const code = `import{a as b,c}from"./index-AB12.js";import"./side-CD34.js";export{x}from"./re-EF56.js";` +
    `const L=()=>import("./lazy-GH78.js");import*as ns from'./ns-IJ90.js'\nimport { d } from "./spaced-KL12.js";`;
  expect(staticImports(code).sort()).toEqual(["index-AB12.js", "ns-IJ90.js", "re-EF56.js", "side-CD34.js", "spaced-KL12.js"]);
});
