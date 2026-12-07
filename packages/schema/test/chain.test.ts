import { describe, expect, test } from "bun:test";
import {
  addStep,
  dropStep,
  parseChain,
  parseSearch,
  parseStep,
  serializeChain,
  serializeSearch,
  stepStr,
  type Chain,
} from "../src";

describe("C14 chains", () => {
  test("a chain round-trips through the URL, with defaults left off", () => {
    const c: Chain = {
      grain: "zip",
      scope: { kind: "city" },
      steps: [
        { measure: { dataset: "liquor", cat: "food-and-beverage-business" }, norm: "raw", keep: "ge", value: 40 },
        { measure: { dataset: "noise311" }, norm: "d", keep: "above" },
        { measure: { dataset: "rent" }, norm: "d", keep: "show" },
      ],
      sort: 1,
    };
    const raw = serializeChain(c);
    expect(raw).toEqual({
      chain: "liquor.food-and-beverage-business:raw:ge:40~noise311:d:above~rent",
      grain: "zip",
      sort: 1,
    });
    expect(parseChain(raw)).toEqual(c);
  });

  test("the chain survives parseSearch and serializeSearch beside the other keys", () => {
    const s = parseSearch({
      chain: "hpdcomplaints.heat-hot-water:homes:top:25~rodents.failed-for-rat-activity:homes",
      scope: "borough:36047",
      layers: "rent,boro",
    });
    expect(s.chain?.scope).toEqual({ kind: "borough", id: "36047" });
    expect(s.chain?.steps[0]).toEqual({
      measure: { dataset: "hpdcomplaints", cat: "heat-hot-water" },
      norm: "homes",
      keep: "top",
      value: 25,
    });
    const out = serializeSearch(s);
    expect(out.chain).toBe("hpdcomplaints.heat-hot-water:homes:top:25~rodents.failed-for-rat-activity:homes");
    expect(out.scope).toBe("borough:36047");
    expect(parseSearch({}).chain).toBeUndefined();
  });

  test("bad steps fall away and never throw", () => {
    expect(parseStep("noise311:per:above")).toBeUndefined(); // unknown count
    expect(parseStep("noise311:d:ge")).toBeUndefined(); // a threshold needs a value
    expect(parseStep("noise311:d:above:3")).toBeUndefined(); // and only a threshold takes one
    expect(parseStep("noise311:d:top:0")).toBeUndefined();
    expect(parseStep("noise311:d:top:2.5")).toBeUndefined();
    expect(parseStep("@home")).toBeUndefined(); // presets are not chain steps
    expect(parseStep("Bad Id")).toBeUndefined();
    expect(parseStep("rent:d:le:2000.5")).toEqual({
      measure: { dataset: "rent" },
      norm: "d",
      keep: "le",
      value: 2000.5,
    });
    expect(parseChain({ chain: "x:y:z~~~" })).toBeUndefined();
    expect(parseChain({ chain: 42 })).toBeUndefined();
    const c = parseChain({ chain: "a~b~a~c~d~e", grain: "lot", sort: "9", scope: "nta:bk0101" });
    if (!c) throw new Error("no chain");
    expect(c.steps.map((s) => stepStr(s))).toEqual(["a", "b", "c", "d"]); // repeats drop, four at most
    expect(c.grain).toBeUndefined();
    expect(c.sort).toBe(0);
    expect(c.scope).toEqual({ kind: "city" });
  });

  test("adding a step appends, replaces a repeat in place, and keeps four", () => {
    const one = addStep(undefined, { measure: { dataset: "liquor" }, norm: "raw", keep: "ge", value: 40 });
    expect(one.steps).toHaveLength(1);
    const two = addStep(one, { measure: { dataset: "noise311" }, norm: "d", keep: "show" });
    const same = addStep(two, { measure: { dataset: "noise311" }, norm: "d", keep: "above" });
    expect(same.steps.map((s) => s.keep)).toEqual(["ge", "above"]);
    let full = same;
    for (const d of ["a", "b", "c"]) full = addStep(full, { measure: { dataset: d }, norm: "d", keep: "show" });
    expect(full.steps.map((s) => s.measure.dataset)).toEqual(["noise311", "a", "b", "c"]);
  });

  test("dropping a step moves the sort with it", () => {
    const c = parseChain({ chain: "a~b~c", sort: "2" });
    const a = parseChain({ chain: "a" });
    if (!c || !a) throw new Error("no chain");
    expect(dropStep(c, 0)?.sort).toBe(1);
    expect(dropStep(c, 2)?.sort).toBe(0);
    expect(dropStep(a, 0)).toBeUndefined();
  });
});
