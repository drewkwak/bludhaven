import { afterAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { config } from "../src/config";
import { inputPrint } from "../src/cubes/points/build";
import { rawDir } from "../src/sources/points/pull";
import { POINT_SOURCES } from "../src/sources/points/sources";

const was = config.dataDir;
const dir = await mkdtemp(join(tmpdir(), "points-skip-"));
config.dataDir = dir;
afterAll(async () => {
  config.dataDir = was;
  await rm(dir, { recursive: true, force: true });
});

const s = POINT_SOURCES[0]!;
const meta = (rowsUpdatedAt: number) => ({ rowsUpdatedAt, watermark: null, through: null, years: [2025] });

test("a source with nothing pulled has no fingerprint, so it is always built", async () => {
  expect(await inputPrint(s, "code", "geo")).toBeNull();
});

test("the fingerprint holds while the pull, the code and the geography hold, and moves when any changes", async () => {
  for (const p of s.parts) await Bun.write(`${rawDir(p)}/meta.json`, JSON.stringify(meta(1)));
  const a = await inputPrint(s, "code", "geo");
  expect(a).not.toBeNull();
  expect(await inputPrint(s, "code", "geo")).toBe(a);
  expect(await inputPrint(s, "code2", "geo")).not.toBe(a);
  expect(await inputPrint(s, "code", "geo2")).not.toBe(a);
  await Bun.write(`${rawDir(s.parts[0]!)}/meta.json`, JSON.stringify(meta(2)));
  expect(await inputPrint(s, "code", "geo")).not.toBe(a);
});
