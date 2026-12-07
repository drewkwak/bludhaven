// Hover hints (lib/tips): always inside the window, and never a copy of the label beside them.
import { describe, expect, test } from "bun:test";
import { isRedundant, placeTip, TIP_EDGE, TIP_GAP } from "../src/lib/tipPlace";

const at = (left: number, top: number, w: number, h: number) => ({ left, top, right: left + w, bottom: top + h });

describe("placeTip", () => {
  test("centres under the control when there is room", () => {
    const p = placeTip(at(500, 15, 40, 32), [120, 24], [1440, 900]);
    expect(p).toEqual({ x: 460, y: 15 + 32 + TIP_GAP, above: false });
  });

  test("shifts left to stay inside the window at the right edge (the theme switch)", () => {
    for (const vw of [1440, 1280, 1024]) {
      const p = placeTip(at(vw - 48, 15, 32, 32), [160, 24], [vw, 800]);
      expect(p.x + 160).toBe(vw - TIP_EDGE);
      expect(p.x).toBeGreaterThanOrEqual(TIP_EDGE);
    }
  });

  test("shifts right at the left edge", () => {
    expect(placeTip(at(2, 15, 20, 20), [200, 24], [1024, 800]).x).toBe(TIP_EDGE);
  });

  test("flips above when it would run past the bottom", () => {
    const p = placeTip(at(300, 770, 40, 24), [120, 24], [1024, 800]);
    expect(p.above).toBe(true);
    expect(p.y).toBe(770 - TIP_GAP - 24);
  });
});

describe("isRedundant", () => {
  test("drops a hint that repeats the label", () => {
    expect(isRedundant("Ask (⌘↵)", "Ask ⌘↵")).toBe(true);
    expect(isRedundant("Share", " share ")).toBe(true);
    expect(isRedundant("", "anything")).toBe(true);
  });
  test("keeps a hint that adds something, or the whole of a cut-off label", () => {
    expect(isRedundant("Switch to light mode", "")).toBe(false);
    expect(isRedundant("Donate to keep Pier free", "Donate")).toBe(false);
    expect(isRedundant("Flatbush Avenue", "Flatbush Avenue", true)).toBe(false);
  });
});
