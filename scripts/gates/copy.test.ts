import { expect, test } from "bun:test";
import { longStrings, MAX } from "./copy";

test("a long JSX caption is flagged, with its expressions counted as one character", () => {
  const src = `const A = () => <p>Live from the city, a new picture every {n} seconds. The city publishes stills, not video, and does not record them.</p>;`;
  const [hit] = longStrings(src);
  expect(hit?.text).toContain("every … seconds");
  expect(hit!.length).toBeGreaterThan(MAX);
});

test("a long string prop is flagged; a terse label is not", () => {
  expect(
    longStrings(
      `<Box caption="Press the picture to open it big, and use the arrow keys to step through every camera nearby on the map." />`,
    ),
  ).toHaveLength(1);
  expect(longStrings(`<Box caption="NYC DOT · live still, every 2s" />`)).toHaveLength(0);
});

test("template expressions don't count toward the length", () => {
  const src =
    'const s = `Lit: ${stepTracts.size.toLocaleString("en-US")} tracts ${measure.rel === "inside" ? "mostly NYCHA" : "near NYCHA"}, by ${word}.`;';
  expect(longStrings(src)).toHaveLength(0);
});

test("code and comments are not copy", () => {
  const src = [
    "// This comment is a long explanation of why the code below does what it does, in several clauses.",
    'const x = items.filter((i) => i.value > 0 && i.label !== "none").map((i) => i.value * 2);',
  ].join("\n");
  expect(longStrings(src)).toHaveLength(0);
});

test("a function signature between two generic types is code, not copy", () => {
  const src = [
    "async function one(boot: Boot, dataset: string): Promise<Years | null> {",
    "  return null;",
    "}",
    "",
    "async function two(boot: Boot, dataset: string, cat: string | undefined, boro: Boro | undefined): Promise<Years | null> {",
    "  return null;",
    "}",
  ].join("\n");
  expect(longStrings(src)).toHaveLength(0);
});
