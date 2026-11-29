import { describe, expect, test } from "bun:test";
import { isRailKey, isRailShut, setRailShut, toggleRail } from "../src/features/shell/railShut";

const key = (
  k: string,
  target: Partial<HTMLElement> = { tagName: "DIV", isContentEditable: false },
  mods: Partial<KeyboardEvent> = {},
) => ({ key: k, metaKey: false, ctrlKey: false, altKey: false, target, ...mods }) as unknown as KeyboardEvent;

describe("rail hide key", () => {
  test("backslash toggles outside text fields", () => expect(isRailKey(key("\\"))).toBe(true));
  test("not while typing", () => {
    expect(isRailKey(key("\\", { tagName: "INPUT", isContentEditable: false }))).toBe(false);
    expect(isRailKey(key("\\", { tagName: "TEXTAREA", isContentEditable: false }))).toBe(false);
    expect(isRailKey(key("\\", { tagName: "DIV", isContentEditable: true }))).toBe(false);
  });
  test("not with a modifier, not other keys", () => {
    expect(isRailKey(key("\\", undefined, { metaKey: true }))).toBe(false);
    expect(isRailKey(key("["))).toBe(false);
  });
});

describe("rail store", () => {
  test("toggle flips; set is idempotent", () => {
    setRailShut(false);
    toggleRail();
    expect(isRailShut()).toBe(true);
    setRailShut(true);
    expect(isRailShut()).toBe(true);
    toggleRail();
    expect(isRailShut()).toBe(false);
  });
});
