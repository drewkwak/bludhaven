import { describe, expect, test } from "bun:test";
import { parseQuestion } from "../src/lib/parse";
import { placeOf, shownPlace, stackOnto } from "../src/lib/stack";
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

describe("a search naming several measures stacks every one (QA, Re-test 35)", () => {
  test("rats, noise and heat in a neighborhood: all three, side by side there", () => {
    const s = stackOnto(base, p("rats, noise and heat in Astoria"), ntaOf);
    expect(s).toEqual({
      refs: [{ dataset: "rodents" }, { dataset: "311x", cat: "noise" }, { dataset: "311x", cat: "heat-hot-water" }],
      focus: "nta:QN0101",
    });
  });
  test("with a measure on the map for the place, the new ones are added beside it, none twice", () => {
    const now: Now = { ...base, layers: ["rodents", "boro"], focus: "nta:QN0101" };
    const s = stackOnto(now, p("rats and bedbugs"), ntaOf);
    expect(s).toEqual({ refs: [{ dataset: "rodents" }, { dataset: "bedbugs" }], focus: "nta:QN0101" });
  });
  test("past four, the rest are named, not dropped silently", () => {
    const s = stackOnto(base, p("rats, bedbugs, noise, heat and shootings in Astoria"), ntaOf);
    expect(s && "refs" in s ? [s.refs.length, s.dropped?.length] : s).toEqual([4, 1]);
  });
  test("several measures with no neighborhood: not a stack (the bar says how to see them all)", () => {
    expect(stackOnto(base, p("rats, noise and heat"), ntaOf)).toBeUndefined();
  });
});

describe("a measure asked alone is about the place on screen (QA-156)", () => {
  const astoria = {
    kind: "nta" as const,
    id: "QN0101",
    name: "Astoria (Central)",
    center: [-73.92, 40.765] as [number, number],
  };
  test("rats with Astoria selected is Astoria's rats", () => {
    expect(placeOf(p("rats"), astoria)?.id).toBe("QN0101");
  });
  test("a place named wins over the one on screen", () => {
    expect(placeOf(p("rats in stuyvesant town"), astoria)?.id).toBe("MN0603");
  });
  test("a question that isn't a measure keeps no place", () => {
    expect(placeOf(p("median rent"), astoria)).toBeUndefined();
    expect(placeOf(p("rats"), undefined)).toBeUndefined();
  });
  test("then the next measure stacks there", () => {
    const now = { ...base, layers: ["rent", "boro", "rodents"], focus: "nta:QN0101" } as Now;
    const s = stackOnto(now, p("noise complaints"), ntaOf);
    expect(s && "refs" in s ? s.refs.length : 0).toBe(2);
  });
});

describe("a neighborhood in parts on screen counts as the place (QA-156)", () => {
  const two = {
    ...places,
    nta: { ...places.nta, QN0102: ["Astoria (East)", "Queens", -73.91, 40.76] },
  } as unknown as Places;
  test("Astoria's two parts are one place, under their shared name", () => {
    const at = shownPlace({ sel: [], focus: "nta:QN0101+QN0102" }, two);
    expect(at).toMatchObject({ kind: "nta", id: "QN0101+QN0102", name: "Astoria" });
    expect(placeOf(p("rats"), at)?.id).toBe("QN0101+QN0102");
  });
  test("an unknown part, or a list of places, is not a place", () => {
    expect(shownPlace({ sel: [], focus: "nta:QN0101+XX9999" }, two)).toBeUndefined();
    expect(shownPlace({ sel: [], focus: "nta:QN0101,nta:QN0102" }, two)).toBeUndefined();
  });
  test("then the next measure stacks there", () => {
    const now = { ...base, layers: ["rent", "boro", "rodents"], focus: "nta:QN0101+QN0102" } as Now;
    const s = stackOnto(now, p("noise complaints"), ntaOf);
    expect(s && "refs" in s ? s.focus : undefined).toBe("nta:QN0101+QN0102");
  });
});
