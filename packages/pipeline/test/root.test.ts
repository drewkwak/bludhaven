// The root manifest and the changelog: updated from what changed, and the same as reading everything.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PUB, publishDataset, rebuildRoot } from "../src/publish/publish";
import { LocalStore } from "../src/publish/store";

let dir = "";
let store: LocalStore;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "root-"));
  store = new LocalStore(dir);
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const draft = (dataset: string, summary: string, kind: "publish" | "correction" = "publish") => ({
  dataset,
  refreshed_at: new Date().toISOString(),
  source_updated_at: {},
  watermark: null,
  inputs: {},
  years: {},
  breaks: {},
  cubes: {},
  changes: { kind, summary },
});
const json = async (f: string): Promise<unknown> => JSON.parse(new TextDecoder().decode(await store.get(PUB + f)));
/** The published files, without the time the root was made. */
const files = async () => {
  const { datasets } = await rebuildRoot(store);
  return { datasets, log: await json("changelog.json") };
};
/** Counts the manifests read while `f` runs, from a store with nothing in memory. */
async function readsOf(f: (s: LocalStore) => Promise<unknown>) {
  const s = new LocalStore(dir);
  const get = s.get.bind(s);
  let n = 0;
  s.get = (k) => {
    if (k.includes("/manifests/")) n++;
    return get(k);
  };
  await f(s);
  return n;
}
/** Everything published so far was written an hour before the last root. */
async function age() {
  const old = new Date(Date.now() - 3_600_000);
  for (const k of await store.list("control/")) await utimes(join(dir, k), old, old);
}

test("an update gives the same files as reading everything", async () => {
  for (const d of ["a", "b", "placeviews"]) await publishDataset(store, draft(d, `${d} one`));
  await age();
  await publishDataset(store, draft("b", "b two"));
  await publishDataset(store, draft("b", "Quality: flags", "correction"));
  const quick = await files();
  await rebuildRoot(store, { full: true });
  expect(await json("changelog.json")).toEqual(quick.log);
  expect(await json("manifest.json")).toHaveProperty("datasets", quick.datasets);
  expect(quick.log).toHaveLength(3);
});

test("a publish reads its own dataset's manifests, not everyone's", async () => {
  for (let i = 0; i < 12; i++) await publishDataset(store, draft(`d${i}`, "one"));
  await age();
  expect(await readsOf((s) => publishDataset(s, draft("d3", "two")))).toBeLessThanOrEqual(2);
  expect(await readsOf((s) => rebuildRoot(s, { full: true }))).toBe(13);
});

test("a publish another job's root missed is picked up by the next rebuild", async () => {
  await publishDataset(store, draft("a", "a one"));
  const before = await Promise.all(["manifest.json", "changelog.json"].map((f) => store.get(PUB + f)));
  await publishDataset(store, draft("b", "b one"));
  // The other job wrote its older root last.
  await store.put(`${PUB}manifest.json`, before[0] ?? "");
  await store.put(`${PUB}changelog.json`, before[1] ?? "");
  const root = await rebuildRoot(store);
  expect(Object.keys(root.datasets).sort()).toEqual(["a", "b"]);
  expect(await json("changelog.json")).toHaveLength(2);
});
