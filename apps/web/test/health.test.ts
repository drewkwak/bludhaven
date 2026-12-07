import { describe, expect, test } from "bun:test";
import { indicatorName, latest, pickAsked, pickIndicator, pickMeasure, type EhdpIndicator } from "../src/lib/health";
import { describeQuery } from "../src/lib/askFits";
import type { Query } from "@bludhaven/schema";

const M = (id: number, type: string, geos = ["CD", "Citywide"]) => ({ id, name: type, type, geos });
const inds: EhdpIndicator[] = [
  { id: 2380, name: "Asthma emergency department visits (adults)", measures: [M(1197, "Number"), M(1198, "Estimated annual rate"), M(1199, "Age-adjusted rate")] },
  { id: 2379, name: "Asthma emergency department visits (age 5 to 17)", measures: [M(1195, "Number"), M(1196, "Estimated annual rate")] },
  { id: 2414, name: "Adults with asthma", measures: [M(1298, "Percent", ["Borough", "UHF34"])] },
  { id: 2, name: "Rent burdened households", measures: [M(5, "Percent")] },
  { id: 3, name: "Heat stress emergency department visits", measures: [M(7, "Age-adjusted rate", ["UHF42"])] },
];

describe("health", () => {
  test("picks the indicator by the question's words, children to children", () => {
    expect(pickIndicator("Asthma rates by neighborhood", inds)?.id).toBe(2380);
    expect(pickIndicator("where do kids go to the ER for asthma most", inds)?.id).toBe(2379);
    expect(pickIndicator("heat stress by neighborhood", inds)?.id).toBe(3);
  });
  test("rent and crime belong to other answers; vague questions pick nothing", () => {
    expect(pickIndicator("where is rent burden highest", inds)).toBeUndefined();
    expect(pickIndicator("which neighborhoods are worst", inds)).toBeUndefined();
  });
  test("a borough or 'high' named, or a second measure, still finds the indicator", () => {
    expect(pickIndicator("neighborhoods in queens with high asthma rates", inds)?.id).toBe(2380);
    expect(pickAsked("neighborhoods in queens with high asthma rates and lots of trucks", inds)?.id).toBe(2380);
    expect(pickAsked("asthma rates and rent", inds)).toBeUndefined();
  });
  test("Ask is told which indicator the built-in answer ranks", () => {
    pickAsked("asthma rates by neighborhood", inds);
    expect(indicatorName(2380)).toBe("Asthma emergency department visits (adults)");
    const q: Query = { op: "rank", entities: [], time: { kind: "latest" }, norm: { kind: "raw" }, measures: [{ dataset: "ehdp", cat: "2380-1199" }] };
    expect(describeQuery(q)).toContain("Asthma emergency department visits");
  });
  test("age-adjusted rate first, never a count, at a geography we can place", () => {
    expect(pickMeasure(inds[0]!)).toEqual({ m: inds[0]!.measures[2]!, geo: "CD" });
    expect(pickMeasure(inds[2]!)).toBeUndefined();
    expect(pickMeasure(inds[4]!)?.geo).toBe("UHF42");
  });
  test("latest period, highest first, with the previous value", () => {
    const out = latest({ "101": [["2022", 14], ["2023", 16]], "102": [["2022", 6], ["2023", null]], "201": [["2021", 50], ["2023", 60]] });
    expect(out?.period).toBe("2023");
    expect(out?.rows).toEqual([{ id: "201", v: 60, prev: 50 }, { id: "101", v: 16, prev: 14 }]);
  });
});

import { asksWhere } from "../src/lib/askLocal";
test("a where question, not one about this place", () => {
  expect(asksWhere("Asthma rates by neighborhood")).toBe(true);
  expect(asksWhere("asthma in my building")).toBe(false);
  expect(asksWhere("tell me about asthma")).toBe(false);
});
test("hottest is a where question", () => expect(asksWhere("Hottest neighborhoods in summer")).toBe(true));

test("two things asked: the indicator named first", () => {
  const two = [
    { id: 2380, name: "Asthma emergency department visits (adults)", measures: [M(1198, "Estimated annual rate", ["CD"])] },
    { id: 2114, name: "Traffic density (trucks)", measures: [M(645, "Truck traffic, Million miles", ["CD"])] },
  ];
  expect(pickAsked("asthma and truck traffic in Queens", two)?.id).toBe(2380);
  expect(pickAsked("truck traffic and asthma", two)?.id).toBe(2114);
});
