// How stories are read (C12 "read", sent once when a reader leaves a story): per story, the median
// time in view and the share of reads that reached halfway and the end.
import type { DetailRow } from "./report";

export interface Reading {
  key: string;
  label: string;
  href: string;
  reads: number;
  /** Median seconds in view. */
  median: number;
  /** Percent of reads that scrolled at least halfway, and to the end (90% of the page or more). */
  half: number;
  end: number;
}

const READ = /^(\/s\/[a-z0-9-]+):(\d{1,4}):(\d{1,3})$/;

interface One {
  secs: number;
  depth: number;
  n: number;
}

function medianOf(all: One[]): number {
  const sorted = [...all].sort((a, b) => a.secs - b.secs);
  const total = sorted.reduce((a, r) => a + r.n, 0);
  let seen = 0;
  for (const r of sorted) {
    seen += r.n;
    if (seen * 2 >= total) return r.secs;
  }
  return 0;
}

const share = (all: One[], min: number, total: number) =>
  total > 0 ? Math.round((all.filter((r) => r.depth >= min).reduce((a, r) => a + r.n, 0) / total) * 100) : 0;

/** Each story's reading, most read first. Rows the beacon didn't shape are skipped. */
export function readsOf(rows: DetailRow[], titles: Record<string, string>): Reading[] {
  const by = new Map<string, One[]>();
  for (const r of rows) {
    const m = READ.exec(r.x);
    if (!m) continue;
    const [, path = "", secs = "0", depth = "0"] = m;
    const list = by.get(path) ?? [];
    list.push({ secs: Number(secs), depth: Number(depth), n: r.n });
    by.set(path, list);
  }
  return [...by]
    .map(([path, all]) => {
      const reads = all.reduce((a, r) => a + r.n, 0);
      return {
        key: path,
        label: titles[path] ?? path.slice(3),
        href: path,
        reads,
        median: medianOf(all),
        half: share(all, 50, reads),
        end: share(all, 90, reads),
      };
    })
    .sort((a, b) => b.reads - a.reads || a.label.localeCompare(b.label));
}

/** "45s", "2m 05s". */
export function secsText(s: number): string {
  if (s < 60) return `${s}s`;
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}
