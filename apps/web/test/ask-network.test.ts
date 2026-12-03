import { describe, expect, test } from "bun:test";
import { networkKey, networkOf } from "../src/ask/network";

describe("networkOf", () => {
  test("keeps IPv4 as it is", () => {
    expect(networkOf("203.0.113.7")).toBe("203.0.113.7");
    expect(networkOf("::ffff:203.0.113.7")).toBe("203.0.113.7");
  });
  test("counts IPv6 by its /64, however the address is written", () => {
    const full = networkOf("2001:0db8:0000:0000:0001:0002:0003:0004");
    expect(full).toBe("2001:db8:0:0::/64");
    expect(networkOf("2001:db8::1:2:3:4")).toBe(full);
    expect(networkOf("2001:db8::5:2:3:4")).toBe(full);
    expect(networkOf("2001:db8::1")).toBe(full);
    expect(networkOf("2001:db8:1:2:3:4:5:6")).toBe("2001:db8:1:2::/64");
  });
  test("a missing address is the local network", () => expect(networkOf(null)).toBe("local"));
});

describe("networkKey", () => {
  test("never contains the address and changes with the day and the salt", async () => {
    const a = await networkKey("203.0.113.7", "2026-12-03", "s");
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(a).not.toContain("203");
    expect(await networkKey("203.0.113.7", "2026-12-03", "s")).toBe(a);
    expect(await networkKey("203.0.113.7", "2026-12-04", "s")).not.toBe(a);
    expect(await networkKey("203.0.113.7", "2026-12-03", "t")).not.toBe(a);
    expect(await networkKey("2001:db8::1", "2026-12-03", "s")).toBe(
      await networkKey("2001:db8::9:9:9:9", "2026-12-03", "s"),
    );
  });
});
