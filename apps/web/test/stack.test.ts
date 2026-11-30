import { describe, expect, test } from "bun:test";
import { parseQuestion } from "../src/lib/parse";
import { stackListed, stackOnto } from "../src/lib/stack";
import { relateQuery } from "../src/lib/measures";
import type { Places } from "../src/lib/data";
import type { ViewSearch } from "@bludhaven/schema";

const places = {
  tract: { "36061004400": ["Census tract 44", "MN0603", -73.97, 40.73] },
  borough: {},
  nta: {
    QN0101: ["Astoria (Central)", "Queens", -73.92, 40.765],
    MN0603: ["Stuyvesant Town-Peter Cooper Village", "Manhattan", -73.97, 40.73],
  },
  zip: {},
} as unknown as Places;
const ntaOf = (t: string) => (places.tract[t] as unknown as [string, string] | undefined)?.[1];
type Now = Pick<ViewSearch, "query" | "layers" | "cat" | "focus" | "sel" | "rank">;
const base: Now = {
  query: undefined,
  layers: ["rent", "boro"],
  cat: undefined,
  focus: undefined,
  sel: [],
  rank: undefined,
};
const p = (q: string) => parseQuestion(q, places);

describe("a new search stacks on the one on the map", () => {
  test("rats after noise complaints, with a tract picked, adds a layer for its neighborhood", () => {
    const now: Now = { ...base, layers: ["311x", "boro"], sel: ["tract:36061004400"], rank: "top" };
    expect(stackOnto(now, p("rats"), ntaOf)).toEqual({
      refs: [{ dataset: "311x" }, { dataset: "rodents" }],
      focus: "nta:MN0603",
    });
  });
  test("a third search adds a third layer", () => {
    const now: Now = {
      ...base,
      query: relateQuery([{ dataset: "311x" }, { dataset: "rodents" }]),
      focus: "nta:QN0101",
    };
    const out = stackOnto(now, p("bedbugs"), ntaOf);
    expect(out && "refs" in out ? out.refs.map((r) => r.dataset) : out).toEqual(["311x", "rodents", "bedbugs"]);
  });
  test("the same place named again still stacks", () => {
    const now: Now = { ...base, layers: ["311x", "boro"], focus: "nta:QN0101" };
    expect(stackOnto(now, p("rats in Astoria"), ntaOf)).toBeTruthy();
  });
  test("no place on the map, another place named, rent, or the same measure: a new question", () => {
    expect(stackOnto({ ...base, layers: ["311x", "boro"] }, p("rats"), ntaOf)).toBeUndefined();
    expect(
      stackOnto({ ...base, layers: ["311x", "boro"], focus: "nta:MN0603" }, p("rats in Astoria"), ntaOf),
    ).toBeUndefined();
    expect(stackOnto({ ...base, focus: "nta:QN0101" }, p("rats"), ntaOf)).toBeUndefined();
    expect(stackOnto({ ...base, layers: ["rodents", "boro"], focus: "nta:QN0101" }, p("rats"), ntaOf)).toBeUndefined();
    expect(
      stackOnto({ ...base, layers: ["311x", "boro"], focus: "nta:QN0101" }, p("highest rats"), ntaOf),
    ).toBeUndefined();
  });
  test("four at most", () => {
    const now: Now = {
      ...base,
      query: relateQuery([{ dataset: "311x" }, { dataset: "rodents" }, { dataset: "bedbugs" }, { dataset: "hpdviol" }]),
      focus: "nta:QN0101",
    };
    expect(stackOnto(now, p("crime"), ntaOf)).toEqual({ full: true });
  });
});

describe("several measures in one question", () => {
  test("rats, noise complaints and heat complaints in Astoria stack at once", () => {
    const q = "rats, noise complaints and heat complaints in Astoria";
    const out = stackListed(base, q, p(q), p, ntaOf);
    expect(out && "refs" in out ? { ds: out.refs.map((r) => r.dataset), focus: out.focus } : out).toEqual({
      ds: ["rodents", "311x", "311x"],
      focus: "nta:QN0101",
    });
  });
  test("one measure, no place, or a borough is not a list", () => {
    expect(stackListed(base, "rats in Astoria", p("rats in Astoria"), p, ntaOf)).toBeUndefined();
    expect(stackListed(base, "rats and noise", p("rats and noise"), p, ntaOf)).toBeUndefined();
    const now: Now = { ...base, focus: "nta:MN0603" };
    expect(stackListed(now, "rats and noise", p("rats and noise"), p, ntaOf)).toEqual({
      refs: [{ dataset: "rodents" }, { dataset: "311x", cat: "noise" }],
      focus: "nta:MN0603",
    });
  });
});
