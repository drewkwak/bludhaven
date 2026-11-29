import { describe, expect, test } from "bun:test";
import type { NetworkKey } from "@bludhaven/schema/owners";
import { keyHeads, keyText } from "../src/features/owners/words";

describe("owner network proof sheet", () => {
  test("column heads number people and withheld offices, and never name either", () => {
    const keys: NetworkKey[] = [
      { k: "addr", label: null, hidden: "home", n: 9 },
      { k: "person", label: null, hidden: "person", n: 7 },
      { k: "person", label: null, hidden: "person", n: 3 },
      { k: "org", label: "KEW GARDENS HILLS LLC", n: 3 },
      { k: "addr", label: null, hidden: "home", n: 2 },
      { k: "deed", label: "ALPHA ONE LLC", to: "BETA TWO LLC", n: 1 },
    ];
    expect(keyHeads(keys)).toEqual(["Office", "Officer A", "Officer B", "Kew Gardens Hills", "Office 2", "Deed"]);
    expect(keyText(keys[5]!)).toBe("A deed for $100 or less from Alpha One LLC to Beta Two LLC");
  });
});
