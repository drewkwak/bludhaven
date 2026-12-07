import { describe, expect, test } from "bun:test";
import { arrival } from "../src/lib/useArrived";

describe("a value that may still be loading (QA-465)", () => {
  test("waits for the value, or gives up after the wait", async () => {
    const a = arrival<string>();
    const late = a.get(1000);
    a.set("places");
    expect(await late).toBe("places");
    expect(await a.get(1000)).toBe("places");
    expect(await arrival<string>().get(5)).toBeUndefined();
  });
});
