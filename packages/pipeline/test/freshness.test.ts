import { afterAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { missingFrom } from "../src/buildings/missing";
import { PUB } from "../src/publish/publish";
import { builtDaysAgo, isDue } from "../src/publish/recent";
import { LocalStore } from "../src/publish/store";
import { behindBy } from "../src/quality/freshness";
import { WORTH_KNOWING } from "../src/standouts/measures";

const day = 86_400_000;
const now = Date.parse("2026-12-21T12:00:00Z");
const ago = (d: number) => new Date(now - d * day).toISOString();

describe("freshness", () => {
  const city = new Map([
    ["wvxf-dwi5", now - 0.2 * day],
    ["hg8x-zxpr", now - 80 * day],
  ]);
  test("a copy 20 days older than the city's is behind; yesterday's isn't", () => {
    const m = (d: number) => ({ refreshed_at: ago(0), source_updated_at: { "wvxf-dwi5": ago(d) } });
    expect(behindBy({ dataset: "hpdopen", allowed: 3 }, m(20.2), city, now)).toEqual({
      dataset: "hpdopen",
      source: "wvxf-dwi5",
      days: 20,
      allowed: 3,
    });
    expect(behindBy({ dataset: "hpdopen", allowed: 3 }, m(1), city, now)).toBeUndefined();
  });
  test("a table the city hasn't touched in months isn't behind, however old our build", () => {
    expect(
      behindBy(
        { dataset: "affordable", allowed: 10 },
        { refreshed_at: ago(60), source_updated_at: { "hg8x-zxpr": ago(80) } },
        city,
        now,
      ),
    ).toBeUndefined();
  });
  test("a monthly table the city changed after our build counts from the build", () => {
    const m = (built: number) => ({ refreshed_at: ago(built), source_updated_at: { "wvxf-dwi5": ago(30) } });
    expect(behindBy({ dataset: "lotstatus", allowed: 10 }, m(1), city, now)).toBeUndefined();
    expect(behindBy({ dataset: "lotstatus", allowed: 10 }, m(12), city, now)?.days).toBe(12);
  });
  test("a set with no city table is judged by its own age", () => {
    expect(
      behindBy({ dataset: "around", allowed: 4 }, { refreshed_at: ago(9), source_updated_at: {} }, city, now),
    ).toEqual({
      dataset: "around",
      source: null,
      days: 9,
      allowed: 4,
    });
  });
});

describe("weekly sets", () => {
  let dir = "";
  afterAll(() => rm(dir, { recursive: true, force: true }));
  test("due by the set's age, and when never built", async () => {
    dir = await mkdtemp(join(tmpdir(), "due-"));
    const store = new LocalStore(dir);
    await store.put("control/subway.json", JSON.stringify({ current: "v1", history: ["v1"], paused: false }));
    await store.put(`${PUB}manifests/subway/v1.json`, JSON.stringify({ refreshed_at: ago(3) }));
    expect(await builtDaysAgo(store, "subway", now)).toBeCloseTo(3);
    expect(await isDue(store, "subway", 7, now)).toBe(false);
    expect(await isDue(store, "subway", 7, now + 3.6 * day)).toBe(true);
    expect(await isDue(store, "asp", 7, now)).toBe(true);
  });
});

test("a buildings build that lost a source, a measure or the stabilized units is named", () => {
  const next = {
    lanes: [
      { key: "hpdviol", sources: ["wvxf-dwi5"] },
      { key: "sales", sources: ["w2pb-icbu", "usep-8jbt"] },
    ],
    measures: [{ key: "hpdviol.open" }],
    rentstab: {},
  };
  const live = JSON.stringify({ headline: next });
  expect(missingFrom(live, next)).toEqual([]);
  expect(missingFrom(undefined, next)).toEqual([]);
  const short = { lanes: [{ key: "sales", sources: ["usep-8jbt"] }], measures: [], rentstab: null };
  expect(missingFrom(live, short)).toEqual([
    "hpdviol",
    "hpdviol (wvxf-dwi5)",
    "sales (w2pb-icbu)",
    "hpdviol.open",
    "rentstab",
  ]);
});

test("Worth knowing leaves out paperwork and inventories", () => {
  for (const m of ["rodents", "bedbugs.units", "lockernyc-reservations", "rodents.failed-for-other-reason"])
    expect(WORTH_KNOWING.has(m)).toBe(false);
  expect(WORTH_KNOWING.size).toBeLessThanOrEqual(40);
});
