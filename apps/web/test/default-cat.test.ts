import { describe, expect, test } from "bun:test";
import { DATASETS } from "@bludhaven/catalog";

describe("the kind a measure opens on", () => {
  test("rats, not every rodent inspection", () => {
    expect(DATASETS.rodents?.cat).toBe("failed-for-rat-activity");
  });
  test("only a few measures set one; the rest open on all kinds", () => {
    expect(Object.values(DATASETS).filter((d) => d.cat).length).toBeLessThan(5);
  });
});
