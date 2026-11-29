import { expect, test } from "bun:test";
import { schoolsByNta, type SchoolsSet } from "../src/lib/schools";

test("a neighborhood's K-8 schools at or above their comparison group, on ELA and math averaged", () => {
  const set: SchoolsSet = {
    schools: {
      a: ["A", "EMS", 2025, 0, 0, { ela: [3.2, 3.0, 300], math: [3.0, 3.1, 300] }],
      b: ["B", "EMS", 2025, 0, 0, { ela: [2.5, 2.9, 200], math: [2.6, 2.8, 200] }],
      c: ["C", "HS", 2025, 0, 0, { grad_4yr: [0.9, 0.8, 400] }],
      d: ["D", "EMS", 2025, 0, 0, { ela: [3.5, 3.0, 100] }],
      e: ["E", "EMS", 2025, 0, 0, { ela: [3.5, 3.0, 100], math: [3.4, 3.0, 100] }],
    },
    nta: { a: "BK0101", b: "BK0101", c: "BK0101", d: "BK0101", e: "QN0101" },
  };
  const m = schoolsByNta(set);
  expect(m.get("BK0101")).toEqual({ schools: 2, above: 1 });
  expect(m.get("QN0101")).toEqual({ schools: 1, above: 1 });
  expect(schoolsByNta({ schools: set.schools }).size).toBe(0);
});
