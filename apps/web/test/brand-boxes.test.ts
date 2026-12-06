import { describe, expect, test } from "bun:test";
import { MARK, MARK_BOXES } from "@bludhaven/ui/brand";

// The searching screen builds the mark from its pieces; they must draw the same mark as the logo.
describe("MARK_BOXES", () => {
  const n = (v: number) => Math.round(v * 100) / 100;
  const d = ([x, y, w, h]: readonly [number, number, number, number]) => `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`;
  test("deck and pilings above the water are the ink", () =>
    expect([MARK_BOXES.deck, ...MARK_BOXES.piles].map(d).join("")).toBe(MARK.paths.fg));
  test("the waterline is the accent", () => expect(d(MARK_BOXES.water)).toBe(MARK.paths.ice));
  test("pilings under the water run deeper further out", () => {
    expect(MARK_BOXES.deep.map(d).join("")).toBe(MARK.paths.deep);
    const h = MARK_BOXES.deep.map((b) => b[3]);
    expect(h[0]! < h[1]! && h[1]! < h[2]!).toBe(true);
  });
});
