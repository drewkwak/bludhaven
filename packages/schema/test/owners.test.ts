import { describe, expect, test } from "bun:test";
import { parseSearch, restoreSearch, serializeSearch } from "../src/search";

describe("owner network on the map", () => {
  test("net is a 10-hex-digit id, kept through a round trip and cleared on restore", () => {
    const s = parseSearch({ net: "0123456789" });
    expect(s.net).toBe("0123456789");
    expect(serializeSearch(s).net).toBe("0123456789");
    expect(parseSearch({ net: "../../etc" }).net).toBeUndefined();
    expect(parseSearch({ net: "0123456789A" }).net).toBeUndefined();
    expect("net" in restoreSearch({}) && restoreSearch({}).net).toBeFalsy();
  });
});
