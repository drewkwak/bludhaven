import { describe, expect, test } from "bun:test";
import { DATASET_INDEX, loadDatasetDetails } from "@bludhaven/catalog";
import { TIER2_NAMES, TIER2_SOURCES } from "../../catalog/src/tier2.fixes";
import TIER2_INDEX from "../../catalog/src/tier2.index.gen.json";
import TIER2_DETAILS from "../../catalog/src/tier2.details.gen.json";

const gen = TIER2_DETAILS as Record<string, { name: string; source: string }>;
const squash = (s: string) => s.replace(/\s+/g, " ").trim();

describe("tier 2 full names and agencies", () => {
  test("every fix names a generated dataset and completes its cut-off text", () => {
    for (const [id, name] of Object.entries(TIER2_NAMES)) {
      expect(gen[id]).toBeDefined();
      expect(name.startsWith(squash(gen[id]!.name))).toBe(true);
      expect(name.length).toBeGreaterThan(gen[id]!.name.length);
    }
    for (const id of Object.keys(TIER2_SOURCES)) {
      expect(gen[id]).toBeDefined();
      expect(gen[id]!.source).toHaveLength(30);
    }
  });

  test("the details show the full text; the index keeps the short one (client bundle)", async () => {
    const details = await loadDatasetDetails();
    for (const [id, name] of Object.entries(TIER2_NAMES)) {
      expect(DATASET_INDEX.find((d) => d.id === id)?.name).toBe(gen[id]!.name);
      expect(details[id]?.name).toBe(name);
    }
    for (const [id, source] of Object.entries(TIER2_SOURCES)) expect(details[id]?.source).toBe(source);
    expect(DATASET_INDEX.filter((d) => d.tier === 2)).toHaveLength(TIER2_INDEX.length);
  });
});
