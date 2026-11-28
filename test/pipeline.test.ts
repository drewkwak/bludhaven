import { describe, expect, test, beforeAll } from "bun:test";
import { Effect } from "effect";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { config } from "../src/config";
import { Duck } from "../src/duck";
import { makePipeline } from "../src/pipeline";
import { makeLocalStore } from "../src/store";
import { makeFake } from "./fake-source";

const run = <A>(e: Effect.Effect<A, unknown>) => Effect.runPromise(e as Effect.Effect<A>);

describe("spike-c pipeline on a fixture", () => {
  const fake = makeFake();
  const dir = mkdtempSync(join(tmpdir(), "spikec-"));
  const cfg = { ...config, start: "2025-11-01", storeDir: join(dir, "store"), workDir: join(dir, "work"), keepVersions: 5, r2: undefined };
  let p: ReturnType<typeof makePipeline>;

  beforeAll(async () => {
    for (let i = 0; i < 300; i++) {
      const month = ["2025-11", "2025-12", "2026-01"][i % 3];
      fake.upsert({ unique_key: String(1000 + i), created_date: `${month}-1${i % 9}T10:00:00.000` });
    }
    const duck = await run(Duck.open());
    p = makePipeline({ cfg, source: fake.src, store: makeLocalStore(cfg.storeDir), duck });
  });

  test("backfill publishes one partition per month", async () => {
    const r = (await run(p.sync())) as any;
    expect(r.result).toBe("backfill");
    expect(r.rows).toBe(300);
    expect(r.parts).toBe(3);
    expect(((await run(p.verify)) as any).result).toBe("ok");
  });

  test("no-change run does nothing", async () => {
    const r = (await run(p.sync())) as any;
    expect(r.result).toBe("no-change");
    expect(((await run(p.precheck)) as any).changed).toBe(false);
  });

  test("incremental applies updates and inserts, rewrites only touched months", async () => {
    fake.upsert({ unique_key: "1003", status: "Closed", closed_date: "2026-02-01T00:00:00.000" }); // 2025-11
    fake.upsert({ unique_key: "9001", created_date: "2026-01-20T00:00:00.000" }); // new, 2026-01
    const before = (await run(p.readCurrent))!;
    const r = (await run(p.sync())) as any;
    expect(r.result).toBe("published");
    expect(r.delta_rows).toBe(3); // 2 changes + 1 re-pulled by the watermark overlap
    expect(r.months_rewritten).toBe(2);
    const after = (await run(p.readCurrent))!;
    expect(after.rows).toBe(301);
    expect(after.parts["2025-12"]!.path).toBe(before.parts["2025-12"]!.path); // untouched, reused
    expect(((await run(p.verify)) as any).result).toBe("ok");
  });

  test("a row that moves month is removed from its old partition", async () => {
    fake.upsert({ unique_key: "1004", created_date: "2025-11-02T00:00:00.000" }); // was 2025-12
    await run(p.sync());
    const v = (await run(p.verify)) as any;
    expect(v.result).toBe("ok");
    expect(v.parquet_rows).toBe(301);
  });

  test("weekly check catches a planted deleted row and removes it", async () => {
    const pl = (await run(p.plantDeleted("2025-12"))) as any;
    expect(((await run(p.readCurrent))!).rows).toBe(302);
    const r = (await run(p.checkDeleted())) as any;
    expect(r.result).toBe("removed");
    expect(r.deleted_upstream).toBe(1);
    expect(r.deleted_sample[0].unique_key).toBe(pl.planted_key);
    expect(((await run(p.readCurrent))!).rows).toBe(301);
    expect(((await run(p.checkDeleted())) as any).result).toBe("clean");
  });

  test("real upstream deletes are caught too", async () => {
    fake.remove("1010");
    const r = (await run(p.checkDeleted())) as any;
    expect(r.deleted_upstream).toBe(1);
    expect(((await run(p.verify)) as any).parquet_rows).toBe(300);
  });

  test("rollback swaps the pointer back to the previous version", async () => {
    const cur = (await run(p.readCurrent))!;
    const r = (await run(p.rollback())) as any;
    expect(r.result).toBe("rolled-back");
    expect(r.to).toBe(cur.previous);
    expect(((await run(p.readCurrent))!).rows).toBe(301);
    expect(((await run(p.verify)) as any).result).toBe("ok");
    const u = (await run(p.rollback(undefined, true))) as any;
    expect(u.to).toBe(cur.version);
    expect(((await run(p.readCurrent))!).rows).toBe(300);
  });
});
