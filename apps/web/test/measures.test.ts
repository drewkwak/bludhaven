import { measuresOf } from "../src/lib/profileRef";
import { describe, expect, test } from "bun:test";
import { parseQuery, serializeQuery } from "@bludhaven/schema";
import { PRESETS } from "@bludhaven/catalog";
import {
  canonical,
  comparePair,
  jumpAt,
  vsCity,
  defOf,
  indexed,
  moved,
  pairsOf,
  pickableOf,
  relateQuery,
  tooFew,
  type MeasureSeries,
  type TractValue,
} from "../src/lib/measures";

const def = (label: string) => ({ ref: { dataset: label }, label, per: "homes" as const });
const series = (label: string, tracts: TractValue[], here: number[] = [10, 10, 10]): MeasureSeries => ({
  def: def(label),
  tracts,
  years: here.map((_, i) => 2021 + i),
  here,
  city: here,
  from: 2021,
  to: 2023,
  ...tooFew(tracts),
});
const tracts = (rates: number[], count = 10) => rates.map((r, i) => ({ id: `t${i}`, count, rate: r }));

describe("several measures in one place (ADR 0028)", () => {
  test("Bed-Stuy's three measures round-trip through the URL as one relate", () => {
    const q = relateQuery([
      { dataset: "bedbugs", cat: "infested_units" },
      { dataset: "rodents", cat: "failed-for-rat-activity" },
      { dataset: "hpd" },
    ]);
    const back = parseQuery(serializeQuery(q));
    expect(measuresOf(back)).toEqual(q.measures as never);
    expect(serializeQuery(q).m).toBe("bedbugs.infested_units,rodents.failed-for-rat-activity,hpd");
  });
  test("the bike-lane study and a rent join are not drawn as measures side by side", () => {
    expect(measuresOf(parseQuery({ op: "relate", m: "bikelanes,collisions.cyclists_injured" }))).toBeUndefined();
    expect(measuresOf(parseQuery({ op: "relate", m: "rent,evictions" }))).toBeUndefined();
    expect(measuresOf(parseQuery({ op: "map", m: "hpd" }))).toBeUndefined();
  });
  test("a measure's words come from the preset, with its own denominator", () => {
    const PICKABLE = pickableOf(PRESETS);
    expect(defOf({ dataset: "rodents", cat: "failed-for-rat-activity" }, PICKABLE)).toMatchObject({
      label: "Failed rat inspections",
      per: "residents",
    });
    expect(defOf({ dataset: "hpd" }, PICKABLE)).toMatchObject({ label: "HPD violations", per: "homes" });
    expect(PICKABLE.every((m) => m.per === "homes" || m.per === "residents")).toBe(true);
  });
  test("a measure with most tracts at zero, or too few records, is too few to tell", () => {
    // Bed-Stuy's bedbugs: 403 homes in three years, 27 of 44 tracts with almost none.
    const bedbugs = Array.from({ length: 44 }, (_, i) => ({
      id: `t${i}`,
      count: i < 27 ? 0 : 2,
      rate: i < 27 ? 0 : 0.5,
    }));
    expect(tooFew(bedbugs)).toMatchObject({ zeros: 27, few: true });
    const rats = series(
      "Failed rat inspections",
      tracts(
        Array.from({ length: 44 }, (_, i) => i),
        40,
      ),
    );
    const p = comparePair(series("Units reported with bedbugs", bedbugs), rats, "Bedford-Stuyvesant");
    expect(p.kind).toBe("few");
    expect(p.tag).toBe("Too few to tell");
    expect(p.words).toContain("27 of Bedford-Stuyvesant's 44 tracts had none");
    expect(p.words).not.toMatch(/cause|because|leads? to/i);
  });
  test("a clear rank link is named with its strength; a weak one on few tracts could be chance", () => {
    const xs = Array.from({ length: 60 }, (_, i) => i);
    const strong = comparePair(
      series("Failed rat inspections", tracts(xs, 50)),
      series(
        "HPD violations",
        tracts(
          xs.map((x) => x * 2 + (x % 3)),
          50,
        ),
      ),
      "Here",
    );
    expect(strong.kind).toBe("link");
    // QA-96: no "link" in the badge and no bare coefficients; the causation caveat is said once, in the lede.
    expect(strong.tag).toBe("Often in the same tracts (very strong)");
    expect(strong.words).not.toMatch(/\bcaus/);
    expect(strong.words).not.toMatch(/\d\.\d\d|positive|link/);
    expect(strong.words).toMatch(
      /^Tracts with more failed rat inspections also tend to have more HPD violations, very strongly, over 60 tracts\./,
    );
    // 12 tracts with a loose pattern: the interval crosses zero.
    const loose = [9, 1, 12, 3, 2, 8, 11, 4, 6, 5, 10, 7];
    const maybe = comparePair(
      series(
        "A",
        tracts(
          loose.map((_, i) => i),
          50,
        ),
      ),
      series("B", tracts(loose, 50)),
      "Here",
    );
    expect(maybe.kind).toBe("maybe");
    expect(maybe.words).toContain("could still be chance");
  });
  test("every pair is compared once, in the order measures were added", () => {
    const m = ["A", "B", "C"].map((l) => series(l, tracts([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 50)));
    expect(pairsOf(m, "Here").map((p) => `${p.a.def.label}${p.b.def.label}`)).toEqual(["AB", "AC", "BC"]);
  });
  test("lines are indexed to their first year; a thin measure gets no line", () => {
    const a = series("A", tracts([1, 2, 3], 50), [20, 30, 40]);
    const thin = series("B", tracts([0, 0, 0], 0), [0, 1, 0]);
    // A late start (a tiny first year) is skipped as the base.
    const late = series("C", tracts([1, 2, 3], 50), [1, 40, 40]);
    expect(indexed([late]).lines[0]).toMatchObject({ base: 2022, values: [null, 100, 100] });
    const ix = indexed([a, thin]);
    expect(ix.years).toEqual([2021, 2022, 2023]);
    expect(ix.lines).toHaveLength(1);
    expect(ix.lines[0]!.values).toEqual([100, 150, 200]);
    expect(moved(ix.lines[0]!.values)).toBe("rose about 2 times");
    expect(moved([100, 104, 96])).toBe("stayed about level");
    expect(moved([100, 70])).toBe("fell about 30%");
  });
  test("bare bedbugs lines up as the units with bedbugs, so one question gets one answer (QA-95)", () => {
    const PICKABLE = pickableOf(PRESETS);
    expect(canonical({ dataset: "bedbugs" }, PICKABLE)).toEqual({ dataset: "bedbugs", cat: "infested_units" });
    expect(canonical({ dataset: "hpd" }, PICKABLE)).toEqual({ dataset: "hpd" });
    expect(canonical({ dataset: "bedbugs", cat: "filings" }, PICKABLE)).toEqual({ dataset: "bedbugs", cat: "filings" });
  });
  test("a one-year doubling is flagged; rates read against the city (QA-97, QA-98)", () => {
    expect(jumpAt([100, 110, 260, 300], [2019, 2020, 2021, 2022])).toEqual({ from: 2020, to: 2021 });
    expect(jumpAt([100, 150, 190], [2019, 2020, 2021])).toBeUndefined();
    // Rat inspections after the 2020 pause: back to normal, not a jump.
    expect(jumpAt([100, 70, 150], [2019, 2020, 2021])).toBeUndefined();
    expect(vsCity(66, 32)).toBe("2.1× the city");
    expect(vsCity(30, 32)).toBe("0.9× the city");
    expect(vsCity(16, 32)).toBe("0.5× the city");
    expect(vsCity(32, 32)).toBe("the same as the city");
    expect(vsCity(400, 32)).toBe("13× the city");
  });
});
