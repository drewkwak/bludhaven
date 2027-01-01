import { afterEach, expect, test } from "bun:test";
import { WORTH_KNOWING } from "../../../packages/pipeline/src/standouts/measures";
import { standoutSentence } from "../src/lib/standouts";
import { WORTH_WORDS } from "../src/lib/worthWords";
import { getLocale, overwriteGetLocale } from "../src/paraglide/runtime.js";

const before = getLocale;
afterEach(() => {
  overwriteGetLocale(before);
});

test("every measure Worth knowing may say has a plain name, and nothing else does", () => {
  expect(Object.keys(WORTH_WORDS).toSorted()).toEqual([...WORTH_KNOWING.keys()].toSorted());
});

test("the name stands in for the source's label, in the page's language", () => {
  const s = {
    m: "hpdcomplaints.heat-hot-water",
    label: "HPD complaints: heat/hot water",
    dir: 1 as const,
    polarity: "worse" as const,
    borough: "Brooklyn",
    rank: 2,
    of: 52,
    ratio: 3.1,
    pct: 97,
    z: 4,
    z_prev: 3,
    q: 0.001,
    score: 5,
    n: 100,
    year: 2025,
    rate: 4,
    peer_rate: 1.3,
  };
  expect(standoutSentence(s, "nta")).toContain("rate of heat and hot water complaints among Brooklyn");
  overwriteGetLocale(() => "zh-hans");
  expect(standoutSentence(s, "nta")).toContain("无暖气或热水的投诉");
  expect(standoutSentence(s, "nta")).not.toMatch(/HPD|heat/);
});
