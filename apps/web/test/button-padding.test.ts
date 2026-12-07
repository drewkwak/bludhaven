// A StyleX conditional value replaces the whole property: `paddingInline: { default: null, … }`
// on a control drawn with the shared button look (parts.ts btn) wipes the button's padding on
// every screen, and the hover fill ends at the label's edge (the header's Suggest pill, Dec 7).
import { expect, test } from "bun:test";
import { Glob } from "bun";

const SIZE =
  /\b(padding|paddingInline|paddingLeft|paddingRight|paddingInlineStart|paddingInlineEnd|paddingBlock|minHeight|height|gap|borderRadius): \{ default: null\b/;

test("styles mixed with the shared button look never reset its padding or size to nothing", async () => {
  const bad: string[] = [];
  for await (const f of new Glob("apps/web/src/**/*.tsx").scan(".")) {
    const src = await Bun.file(f).text();
    if (!src.includes("part.btn")) continue;
    src.split("\n").forEach((l, i) => {
      if (SIZE.test(l)) bad.push(`${f}:${i + 1}: ${l.trim()}`);
    });
  }
  expect(bad).toEqual([]);
});
