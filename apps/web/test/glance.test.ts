import { describe, expect, test } from "bun:test";
import { firstGroup, glanceGroups, groupOf, shortLine } from "../src/features/dossier/glance";
import type { Headline } from "../src/features/dossier/headlines";

const h = (key: string, title: string, tone: Headline["tone"] = "worse", tag = key): Headline => ({
  key,
  tag,
  tone,
  title,
  body: "",
  href: "#",
  go: "See",
  score: 50,
});

describe("groupOf", () => {
  test("puts each kind of headline in its group", () => {
    expect(groupOf(h("rats", ""))).toBe("pests");
    expect(groupOf(h("sandy", ""))).toBe("pests");
    expect(groupOf(h("stab", ""))).toBe("rent");
    expect(groupOf(h("evict", ""))).toBe("rent");
    expect(groupOf(h("network", ""))).toBe("building");
    expect(groupOf(h("landlord", ""))).toBe("landlord");
    expect(groupOf(h("subway-late", ""))).toBe("transit");
    expect(groupOf(h("planned", ""))).toBe("street");
    expect(groupOf(h("hazard", ""))).toBe("building");
    expect(groupOf(h("kind", "", "typical", "ownership"))).toBe("landlord");
    expect(groupOf(h("kind", "", "typical", "this lot"))).toBe("building");
  });
});

describe("shortLine", () => {
  test("keeps the first clause", () => {
    expect(shortLine("Rats were found on 4 of the last 19 inspections, most recently this month.")).toBe(
      "Rats were found on 4 of the last 19 inspections",
    );
    expect(shortLine("Every apartment here is rent-stabilized.")).toBe("Every apartment here is rent-stabilized");
  });
  test("keeps a number's thousands and a short first clause's next one", () => {
    expect(shortLine("8,764 homes, all rent-stabilized.")).toBe("8,764 homes, all rent-stabilized");
    expect(shortLine("In 2012, the surge reached it.")).toBe("In 2012, the surge reached it");
  });
});

describe("glanceGroups", () => {
  const pool = [
    h("rats", "Rats were found on 4 of the last 19 inspections, most recently this month."),
    h("hazard", "9 immediately hazardous violations are open here, including no hot water."),
    h("stab", "Every apartment here is rent-stabilized.", "better"),
  ];
  const groups = glanceGroups(pool, { transit: "4 min to 1 Av (L)" });
  test("six groups in a fixed order", () => {
    expect(groups.map((g) => g.key)).toEqual(["building", "pests", "rent", "landlord", "transit", "street"]);
  });
  test("a seventh, Businesses, only on a lot with businesses", () => {
    expect(glanceGroups(pool, { biz: "Oval's Bagels and 2 more" }).at(-1)).toMatchObject({ key: "biz", line: "Oval's Bagels and 2 more" });
    expect(glanceGroups(pool, { biz: null }).map((g) => g.key)).not.toContain("biz");
  });
  test("a group's line is its most important headline, with its tone", () => {
    expect(groups[1]).toMatchObject({ line: "Rats were found on 4 of the last 19 inspections", tone: "worse" });
    expect(groups[2]).toMatchObject({ tone: "better" });
  });
  test("a group with no headline shows its plain fact, or says nothing is flagged", () => {
    expect(groups[4]).toMatchObject({ line: "4 min to 1 Av (L)", tone: null, items: [] });
    expect(groups[3]).toMatchObject({ line: "Nothing flagged", tone: null });
  });
  test("the first group opened holds the most important headline", () => {
    expect(firstGroup(pool)).toBe("pests");
    expect(firstGroup([])).toBe("building");
  });
});
