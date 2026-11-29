import { expect, test } from "bun:test";
import { friendlyName, LAYER_INFO } from "@bludhaven/catalog";

test("listed datasets show their titles and keep the publisher's name (QA-83)", () => {
  expect(LAYER_INFO["housing-database-project-level"]).toMatchObject({
    name: "New housing projects",
    official: "Housing Database Project Level Files",
  });
  expect(LAYER_INFO.dob!.name).toBe("Building permits");
  expect(LAYER_INFO.evictions).not.toHaveProperty("official");
});

test("unlisted catalog names lose date tails, bare acronyms, system prefixes and cut words", () => {
  expect(friendlyName("Mined Land Permits: Beginning 1974")).toBe("Mined Land Permits");
  expect(friendlyName("Risk Based Inspections (RBIS)")).toBe("Risk Based Inspections");
  expect(friendlyName("DEP Green Infrastructure (Medians)")).toBe("DEP Green Infrastructure (Medians)");
  expect(friendlyName("DOB NOW: Safety – Facades Compliance Filings")).toBe("Facades Compliance Filings");
  expect(friendlyName("Industrial & Commercial Abatement Program (ICAP) Businesses that recei")).toBe(
    "Industrial & Commercial Abatement Program Businesses",
  );
  expect(friendlyName("City of New York Municipal Solar-Readiness Assessment (Local Law 24 of")).toBe(
    "City of New York Municipal Solar-Readiness Assessment",
  );
  expect(friendlyName("facilities")).toBe("Facilities");
});

test("every overlay has a title", () => {
  for (const [id, l] of Object.entries(LAYER_INFO)) expect(l.name.length, id).toBeGreaterThan(2);
});
