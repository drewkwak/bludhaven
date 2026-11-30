import { describe, expect, test } from "bun:test";
import { sideways } from "../src/lib/swipe";

const wheel = (deltaX: number, deltaY: number, ctrlKey = false) => ({ deltaX, deltaY, ctrlKey }) as WheelEvent;

describe("a sideways swipe is the browser's Back, not a map move", () => {
  test("mostly sideways, no pinch", () => {
    expect(sideways(wheel(-40, 3))).toBe(true);
    expect(sideways(wheel(30, 0))).toBe(true);
  });
  test("scrolls, diagonals and pinches stay with the map", () => {
    expect(sideways(wheel(2, 40))).toBe(false);
    expect(sideways(wheel(20, 15))).toBe(false);
    expect(sideways(wheel(-40, 0, true))).toBe(false);
    expect(sideways(wheel(0, 0))).toBe(false);
  });
});
