import { expect, test } from "bun:test";
import { biasKey } from "../src/sets/precincts";

test("a bias motive's short key", () => {
  expect(biasKey("ANTI-ASIAN")).toBe("asian");
  expect(biasKey("ANTI-MALE HOMOSEXUAL (GAY)")).toBe("male-homosexual-gay");
  expect(biasKey(" ANTI-JEWISH ")).toBe("jewish");
  expect(biasKey("")).toBe("other");
});
