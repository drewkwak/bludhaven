import { expect, test } from "bun:test";
import { hashTarget } from "../src/lib/hashLanding";

const doc = (ids: string[]) => ({
  getElementById: (id: string) => (ids.includes(id) ? ({ id } as unknown as HTMLElement) : null),
});

test("a plain section id names its element; anything else names none", () => {
  expect(hashTarget("#stabilized", doc(["stabilized"]))?.id).toBe("stabilized");
  expect(hashTarget("#lane-hpdviol", doc(["strip"]))).toBeNull();
  expect(hashTarget("", doc(["stabilized"]))).toBeNull();
  expect(hashTarget("#a b", doc(["a b"]))).toBeNull();
  expect(hashTarget("#1abc", doc(["1abc"]))).toBeNull();
});
