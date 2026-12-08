import { afterAll, beforeAll, describe, expect, mock, setSystemTime, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// The building page's data, read from the e2e fixture bucket through the same R2 binding the app
// uses. (The place map's equivalence was checked on all 2,798 real places, outside the tests: the
// fixture's tiles don't cover a whole place.) The snapshots were taken before the reads were reordered for speed
// (scripts/perf/bench.ts found these the slowest page and endpoint), so a change in what they
// answer fails here, whatever order the reads run in.
const dir = mkdtempSync(join(tmpdir(), "slow-paths-"));
Bun.spawnSync(["tar", "-xzf", join(import.meta.dir, "../e2e/fixture/pub.tar.gz"), "-C", dir]);
// An early clock: the root manifest is kept a minute by time read, and other files' tests move the
// clock to their own day, which must be later than this one's for the kept copy to have expired.
beforeAll(() => setSystemTime(new Date("2026-01-01T00:00:00Z")));
afterAll(() => {
  setSystemTime();
  rmSync(dir, { recursive: true, force: true });
});

const bucket = {
  get: async (key: string, opts?: { range?: { offset: number; length: number } }) => {
    {
      const path = join(dir, "bucket", key);
      try {
        if (!statSync(path).isFile()) return null;
      } catch {
        return null;
      }
      const all = readFileSync(path);
      const b = opts?.range ? all.subarray(opts.range.offset, opts.range.offset + opts.range.length) : all;
      const buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
      return { size: buf.byteLength, arrayBuffer: async () => buf };
    }
  },
};
void mock.module("cloudflare:workers", () => ({ env: { PUB: bucket }, waitUntil: () => {} }));
const { loadBuilding } = await import("../src/features/dossier/data.server");

const BBL = "1009720001";

describe("building page data", () => {
  test("is what it was before the reads were reordered", async () => {
    const v = await loadBuilding(BBL);
    expect(JSON.stringify(v)).toMatchSnapshot();
  });
  test("a lot that isn't there is still missing", async () => {
    expect(await loadBuilding("1009720999")).toEqual({ missing: "lot" });
  });
});
