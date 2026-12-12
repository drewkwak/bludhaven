// G15's budgets: the base in budgets.json plus every raise in budget-raises/*.json. Each PR that
// needs room adds its own file, so parallel PRs never conflict on budgets.json, and two raises to
// the same route add up instead of one overwriting the other (see budget-raises/README.md).
import { Glob } from "bun";

export type Budget = { js: number; css: number; font: number; total: number };
export type Budgets = { routes: Record<string, Budget>; lazyChunk: number };
export type Raise = { reason?: string; routes?: Record<string, Partial<Budget>>; lazyChunk?: number };

export const MAX_RAISES = 5;

const KEYS = ["js", "css", "font", "total"] as const;
const round1 = (n: number) => Math.round(n * 10) / 10;

/** The base with every raise added. A raise for a route the base lacks is an error. */
export function withRaises(base: Budgets, raises: [string, Raise][]): Budgets {
  if (raises.length > MAX_RAISES)
    throw new Error(
      `budget-raises has ${raises.length} files (max ${MAX_RAISES}); fold them into budgets.json and delete them`,
    );
  const routes = Object.fromEntries(Object.entries(base.routes).map(([r, b]) => [r, { ...b }]));
  let lazyChunk = base.lazyChunk;
  for (const [file, x] of raises) {
    if (!x.reason?.trim()) throw new Error(`${file}: a raise needs a "reason"`);
    for (const [r, add] of Object.entries(x.routes ?? {})) {
      const b = routes[r];
      if (!b) throw new Error(`${file}: ${r} is not a route in budgets.json`);
      for (const k of KEYS) b[k] = round1(b[k] + (add[k] ?? 0));
    }
    lazyChunk = round1(lazyChunk + (x.lazyChunk ?? 0));
  }
  return { routes, lazyChunk };
}

export async function loadBudgets(dir = "scripts/gates"): Promise<Budgets> {
  const base = (await Bun.file(`${dir}/budgets.json`).json()) as Budgets;
  const files = [...new Glob("*.json").scanSync(`${dir}/budget-raises`)].sort();
  const raises = await Promise.all(
    files.map(async (f): Promise<[string, Raise]> => [
      f,
      (await Bun.file(`${dir}/budget-raises/${f}`).json()) as Raise,
    ]),
  );
  return withRaises(base, raises);
}
