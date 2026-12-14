import { describe, expect, test } from "bun:test";
import { changeLine, compareKind, paceOf, toDateNote } from "../src/lib/paceWords";

const full = { year: 2025, partial: 2026, share: 0.95, period: "2025" };
const ytd = { year: 2026, partial: 2026, share: 0.95, period: "2026 to Dec 12" };

describe("a year so far against the year before", () => {
  test("a part year is scaled to last year's pace, not set against all of it (2026 so far read as a fall)", () => {
    expect(paceOf(full)).toBe(1);
    expect(paceOf(ytd)).toBe(0.95);
    expect(paceOf({ ...ytd, share: undefined })).toBeNull();
    expect(paceOf({ ...ytd, share: 0.2 })).toBeNull();
    // 95 so far against 100 for all of 2025 is the same pace, not a 5% drop.
    expect(changeLine(ytd, 95, 100)).toContain("same as 2025's pace");
    expect(changeLine(ytd, 27, 50)).toMatch(/^Down 43% on 2025's pace/);
    expect(changeLine(full, 50, 23)).toMatch(/^Up 117% on 2024, more than chance/);
  });
  test("no fair comparison, no words", () => {
    expect(changeLine({ ...ytd, share: undefined }, 27, 50)).toBe("");
    expect(compareKind({ ...ytd, share: undefined }, 50)).toBe("none");
    expect(compareKind(ytd, 50)).toBe("pace");
    expect(compareKind(full, 0)).toBe("none");
    expect(toDateNote(ytd, true)).toContain("scaled to the same share");
    expect(toDateNote(full, true)).toBe("2026 is to date.");
  });
});
