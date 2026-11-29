// One family's tests through Benjamini–Hochberg and then the confirming half (ADR 0014).
import { passes, type Candidate } from "./scan";
import { bh } from "./stats";

export function selectFamily<T extends { c: Candidate }>(
  tests: T[],
): (T & { q: number; pass: boolean })[] {
  const q = bh(tests.map((t) => t.c.p));
  return tests.map((t, i) => ({ ...t, q: q[i]!, pass: passes(t.c, q[i]!) }));
}
