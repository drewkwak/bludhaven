// The building page names records in words, not agency initials (Karen round 29): the timeline, the
// opening line and the record box all read PLAIN_LANES.
import { expect, test } from "bun:test";
import { BUILDING_LANES } from "@bludhaven/schema/building";
import { PLAIN_LANES } from "../src/features/dossier/plainLanes";

test("every lane named by an agency's initials has words for the summary", () => {
  for (const l of BUILDING_LANES) if (/^(HPD|DOB|ECB)\b/.test(l.label)) expect(PLAIN_LANES[l.key]).toBeDefined();
  const words = Object.values(PLAIN_LANES).flatMap((p) => [p.many, p.one]);
  expect(words.join(" ")).not.toMatch(/\b(HPD|DOB|ECB)\b/);
});
