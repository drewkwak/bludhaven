import { Effect } from "effect";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Source } from "../src/source";
import { monthRange } from "../src/source";

/** In-memory stand-in for Socrata. Writes CSV the way Socrata does (every field quoted). */
export interface Row { unique_key: string; created_date: string; closed_date: string; complaint_type: string; status: string; descriptor: string; latitude: string; ":id": string; ":updated_at": string }

const quote = (v: string) => `"${v.replaceAll('"', '""')}"`;
const COLS: (keyof Row)[] = ["unique_key", "created_date", "closed_date", "complaint_type", "status", "descriptor", "latitude", ":id", ":updated_at"];

export const makeFake = () => {
  const rows = new Map<string, Row>();
  let clock = Date.parse("2026-01-01T00:00:00Z");
  const tick = () => new Date((clock += 3_600_000)).toISOString(); // ...Z like Socrata
  let seq = 0;
  const write = (dir: string, list: Row[], cols = COLS) => {
    mkdirSync(dir, { recursive: true });
    const f = join(dir, `fake-${seq++}.csv`);
    const lines = [cols.map(quote).join(","), ...list.map((r) => cols.map((c) => quote(r[c])).join(","))];
    Bun.write(f, lines.join("\n") + "\n");
    return f;
  };
  const stats = { requests: 0, throttled: 0, retries: 0, bytes: 0 };
  const src: Source = {
    stats,
    metadata: Effect.sync(() => ({ name: "fake", rowsUpdatedAt: new Date(clock).toISOString(), viewLastModified: null, dataUpdatedAt: null })),
    maxUpdatedAt: Effect.sync(() => {
      const m = [...rows.values()].map((r) => r[":updated_at"]).sort().at(-1);
      return m ? m.replace(/Z$/, "") : null;
    }),
    pullMonth: (month, dir) => Effect.sync(() => {
      const { from, to } = monthRange(month);
      return [write(dir, [...rows.values()].filter((r) => r.created_date >= from && r.created_date < to))];
    }),
    pullUpdatedSince: (since, dir) => Effect.sync(() => [write(dir, [...rows.values()].filter((r) => r[":updated_at"].replace(/Z$/, "") > since))]),
    countsByMonth: Effect.sync(() => {
      const c: Record<string, number> = {};
      for (const r of rows.values()) c[r.created_date.slice(0, 7)] = (c[r.created_date.slice(0, 7)] ?? 0) + 1;
      return c;
    }),
    keysForMonth: (month, dir) => Effect.sync(() => {
      const { from, to } = monthRange(month);
      return write(dir, [...rows.values()].filter((r) => r.created_date >= from && r.created_date < to), ["unique_key"]);
    }),
  };
  const upsert = (r: Partial<Row> & { unique_key: string }) => {
    const prev = rows.get(r.unique_key);
    const base: Row = prev ?? { unique_key: r.unique_key, created_date: "2026-01-01T00:00:00.000", closed_date: "", complaint_type: "Noise", status: "Open", descriptor: 'Loud "music"\nat night', latitude: "40.7", ":id": `row-${r.unique_key}`, ":updated_at": "" };
    rows.set(r.unique_key, { ...base, ...r, ":updated_at": tick() });
  };
  return { src, rows, upsert, remove: (k: string) => rows.delete(k) };
};
