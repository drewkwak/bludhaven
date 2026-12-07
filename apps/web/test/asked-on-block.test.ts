import { describe, expect, test } from "bun:test";
import { askedOnBlock } from "../src/lib/askedName";

describe("askedOnBlock", () => {
  const block = ["94 HAVEMEYER STREET", "29 HOPE STREET", "27 HOPE STREET", "90 HAVEMEYER STREET"];
  test("a corner lot's side-street address counts when its street and number are on the block", () => {
    expect(askedOnBlock("35 Hope St", block)).toBe(true);
  });
  test("a street that doesn't touch the block, or a number far off it, doesn't", () => {
    expect(askedOnBlock("35 Grand St", block)).toBe(false);
    expect(askedOnBlock("300 Hope St", block)).toBe(false);
    expect(askedOnBlock("Hope St", block)).toBe(false);
  });
  test("Queens hyphenated numbers stay within their hyphen block", () => {
    expect(askedOnBlock("34-20 31st Ave", ["34-12 31ST AVENUE"])).toBe(true);
    expect(askedOnBlock("35-12 31st Ave", ["34-12 31ST AVENUE"])).toBe(false);
  });
});
