import { describe, expect, test } from "bun:test";
import { findingId, findingPath, isFindingId, type Finding } from "@bludhaven/schema/finding";
import { byStrength, certainty, headline, mapHref, plainCodes, plainFinding, times } from "../src/features/findings/words";
import { lede, marks } from "../src/features/findings/page-words";
import { findingCard } from "../../og/src/card";

const f: Finding = {
  id: "", kind: "changepoint", status: "published", dataset: "nypd", measure: "complaints.felony", cat: "felony", level: "nta", geo_id: "BK0101",
  place: "Greenpoint", label: "Felony (NYPD complaints)", since: "2025-03", from: "2025-03", to: "2026-10", observed: 1234, expected: 500,
  ratio: 2.47, ratio_lo: 2.1, ratio_hi: 2.9, q: 0.001, p_confirm: 0.002, months: [["2026-09", 30, 12], ["2026-10", 40, 12]],
  text: "Since March 2025, …", caveat: "It shows a change in recorded numbers, not why it happened.", go: { layers: ["nypd", "boro"], focus: "nta:BK0101", cat: "felony" },
  first_seen: "2026-11-29", last_seen: "2026-11-29",
};
f.id = findingId(f);

describe("findings in the app", () => {
  test("ids are stable, URL-safe and checked", () => {
    expect(f.id).toBe("changepoint~nypd~complaints.felony~nta~BK0101");
    expect(isFindingId(f.id)).toBe(true);
    expect(isFindingId("../etc/passwd")).toBe(false);
    expect(findingPath(f.id)).toBe("/f/changepoint~nypd~complaints.felony~nta~BK0101");
  });
  test("words", () => {
    expect(times(2.47)).toBe("2.5×");
    expect(times(0.381)).toBe("0.38×");
    expect(headline(f)).toBe("Felony (NYPD complaints) at 2.5× the earlier share");
    expect(certainty(f)).toContain("held in the other months");
  });
  test("the map link opens the dataset focused on the place, with the category", () => {
    const u = new URLSearchParams(mapHref(f).slice(2));
    expect(u.get("layers")).toBe("nypd,boro");
    expect(u.get("focus")).toBe("nta:BK0101");
    expect(u.get("cat")).toBe("felony");
  });
  test("the share card states the ratio, the records and that it held, and says it is not a cause", () => {
    const c = findingCard(f);
    expect(c.kicker).toBe("Finding · Greenpoint");
    expect(c.stats.map((s) => s.value)).toEqual(["2.5×", "1,234", "Held"]);
    expect(c.where).toContain("not why");
    expect(c.chart!.values).toEqual([30, 40]);
  });
});

describe("the finding page's words", () => {
  const g: Finding = { ...f, months: [["2025-01", 10, 10], ["2025-02", 12, 11], ["2025-03", 30, 12], ["2025-04", 44, 12], ["2025-05", 35, 12]], since: "2025-03", from: "2025-03", to: "2025-05", observed: 109, expected: 36 };
  test("the lede gives the counts behind the ratio", () => {
    expect(lede(g)).toBe("109 recorded from March to May 2025, where Greenpoint's earlier share of the city's total would give about 36.");
    expect(lede({ ...g, kind: "anomaly" })).toContain("usual share");
  });
  test("a landlord's buildings: its own lede, and the network's page instead of the map", () => {
    const n: Finding = { ...g, kind: "network", level: "network", geo_id: "a1b2c3d4e5", place: "the network around ACME REALTY LLC", from: "2025-01", to: "2025-12", observed: 412, expected: 98, ratio: 4.2 };
    expect(lede(n)).toBe("412 recorded on its buildings in 2025, where buildings like them would have had about 98.");
    expect(mapHref(n)).toBe("/o/a1b2c3d4e5");
    expect(isFindingId(findingId(n))).toBe(true);
    expect(certainty(n)).toContain("held the year before");
  });
  test("the chart notes: where the claim starts, the usual level before it, and its peak", () => {
    const m = marks(g);
    expect(m.at).toBe(2);
    expect(m.usual).toBe(11);
    expect(m.peak).toEqual({ ym: "2025-04", value: 44, index: 3 });
  });
});

describe("plainCodes (QA-13)", () => {
  test("rewrites the city's category codes as words", () => {
    expect(plainCodes("Sidewalk Shed/Supported Scaffold/Inadequate/Defect/None/NO (DOB complaints)")).toBe("Sidewalk shed or scaffold defects (DOB complaints)");
    expect(plainCodes("Since July 2025, Building Shaking/Vibrating/Struct Stability Affected (DOB complaints) in Glendale")).toBe("Since July 2025, Building shaking or structural damage (DOB complaints) in Glendale");
    expect(plainCodes("Permit: None (Building/PA/Demo etc.) (DOB complaints)")).toBe("Work without a permit (DOB complaints)");
    expect(plainCodes("Heat/Hot Water/None (HPD complaints)")).toBe("Heat or hot water (HPD complaints)");
    expect(plainCodes("Felony (NYPD complaints)")).toBe("Felony (NYPD complaints)");
  });
  test("a label starts with a capital; strongest findings come first", () => {
    expect(plainFinding({ label: "failed for other reason (Rodent inspections)" }).label).toBe("Failed for another reason (Rodent inspections)");
    expect([{ ratio: 5.9 }, { ratio: 7.5 }, { ratio: 0.1 }, { ratio: 3.8 }].sort(byStrength).map((x) => x.ratio)).toEqual([0.1, 7.5, 5.9, 3.8]);
  });
});
