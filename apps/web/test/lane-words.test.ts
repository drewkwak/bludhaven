// The building page's summary names records in words, not agency initials (Karen round 29).
import { expect, test } from "bun:test";
import { BUILDING_LANES } from "@bludhaven/schema/building";
import { LANE_WORDS } from "../src/features/dossier/plain";

test("every lane named by an agency's initials has words for the summary", () => {
  for (const l of BUILDING_LANES) if (/^(HPD|DOB|ECB)\b/.test(l.label)) expect(LANE_WORDS[l.key]).toBeDefined();
  expect(Object.values(LANE_WORDS).join(" ")).not.toMatch(/\b(HPD|DOB|ECB)\b/);
});
