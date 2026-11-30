import { expect, test } from "bun:test";
import { landlordName, linkedBy, networkTitle } from "../src/features/owners/words";
import { prettyOwner } from "../src/features/dossier/format";
import { lotName } from "../src/features/place/failing";

test("an address is never a landlord's name (QA-91, audit M)", () => {
  expect(networkTitle("1200 GRAND CONCOURSE", false)).toBe("An unnamed landlord group");
  expect(networkTitle("ACME MANAGEMENT LLC", false)).not.toMatch(/^Owner at/);
  expect(networkTitle("1200 GRAND CONCOURSE LLC", false)).not.toMatch(/^Owner at/);
  expect(networkTitle("97-20 57TH AVENUE", true)).toBe("An unnamed landlord group");
  expect(networkTitle("BPP ST OWNER LLC", true)).toBe(prettyOwner("BPP ST OWNER LLC"));
  // A building's landlord is its own owner of record first (audit M: Stuy Town showed a sibling LLC).
  expect(landlordName("BPP ST OWNER LLC", { name: "BPP PARKER TOWER PROPERTY OWNER LLC" })).toBe(prettyOwner("BPP ST OWNER LLC"));
  expect(landlordName("97-20 57TH AVENUE", { name: "LEFRAK CITY LLC" })).toBe(prettyOwner("LEFRAK CITY LLC"));
  expect(landlordName(null, null)).toBeNull();
});

test("a building without a house number says which lot on the street (QA-91)", () => {
  expect(lotName("350 5TH AVENUE", "1009720001")).toBe("350 5th Avenue");
  expect(lotName("LINCOLN AVENUE", "3012340005")).toBe("A building on Lincoln Avenue (block 1234, lot 5)");
  expect(lotName(null, "3012340005")).toBe("Tax lot 3-01234-0005");
});

test("owner names keep initials in capitals, not street abbreviations", () => {
  expect(prettyOwner("BPP ST OWNER LLC")).toBe("BPP St Owner LLC");
  expect(prettyOwner("BPP PCV OWNER LLC")).toBe("BPP PCV Owner LLC");
  expect(prettyOwner("ST MARKS MGMT LLC")).toBe("St Marks Mgmt LLC");
});

test("what ties a landlord's lots together reads as plain words", () => {
  const k = (kind: "org" | "addr" | "person" | "deed", n: number) => ({ k: kind, n }) as Parameters<typeof linkedBy>[0][number];
  expect(linkedBy([k("org", 2), k("addr", 4), k("person", 4)])).toBe(
    "the same company name on several lots, a shared business address and one officer who signs for several buildings",
  );
  expect(linkedBy([k("person", 3), k("person", 2)])).toBe("2 officers who each sign for several buildings");
});
