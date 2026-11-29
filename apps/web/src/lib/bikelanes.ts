// "Does a new bike lane reduce crashes?" (usefulness Q49): a before-and-after with a comparison
// group, never a controlled study. A neighborhood counts as getting lanes in the year it gained the
// most protected lane (DOT class I), when that was at least `minKm`; cyclists injured in its crashes
// over the `w` years before that year are set against the `w` years after, and the change is read
// against the same years in neighborhoods that got almost no protected lane, so a citywide swing
// (2020's empty streets, more people cycling) doesn't pass for an effect.

/** [[install year (0 = unknown), km of I, II, III, L], ...] for one place. */
export type LaneRows = (number | string)[][];
export interface LaneEffectRow { id: string; year: number; km: number; pre: number; post: number; chg: number; ctrlChg: number; diff: number }

/** A comparison of fewer neighborhoods than this widens to the quarter with the least protected lane. */
export const MIN_CONTROL = 5;
const sum = (m: ReadonlyMap<number, number> | undefined, a: number, b: number) => { let n = 0; for (let y = a; y <= b; y++) n += m?.get(y) ?? 0; return n; };
const pct = (a: number, b: number) => (a > 0 ? (b / a - 1) * 100 : NaN);
export const medianOf = (xs: readonly number[]) => { const s = [...xs].sort((a, b) => a - b), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2]! : (s[n / 2 - 1]! + s[n / 2]!) / 2) : NaN; };

export function laneEffect(lanes: Readonly<Record<string, LaneRows>>, injured: ReadonlyMap<string, ReadonlyMap<number, number>>, o: { first: number; last: number; minKm?: number; ctrlKm?: number; w?: number; minPre?: number; keep?: (id: string) => boolean }) {
  const minKm = o.minKm ?? 1, ctrlKm = o.ctrlKm ?? 0.3, w = o.w ?? 3, minPre = o.minPre ?? 10;
  // The set writes install years as strings ("2017"); "2017" + 1 would be "20171", so read them as numbers.
  const yr = (r: LaneRows[number]) => Number(r[0]);
  const protectedKm = (rows: LaneRows | undefined, a: number, b: number) => (rows ?? []).filter((r) => yr(r) >= a && yr(r) <= b).reduce((x, r) => x + (Number(r[1]) || 0), 0);
  // Parks, airports and cemeteries have no streets to speak of: neither treated nor a fair comparison.
  const ids = [...injured.keys()].filter((id) => !o.keep || o.keep(id));
  const km = new Map(ids.map((id) => [id, protectedKm(lanes[id], o.first - w, o.last + w)]));
  // Where nearly every neighborhood got some protected lane, the comparison is the quarter that got least.
  let control = ids.filter((id) => km.get(id)! <= ctrlKm), least = false;
  if (control.length < MIN_CONTROL) { control = [...ids].sort((a, b) => km.get(a)! - km.get(b)!).slice(0, Math.max(MIN_CONTROL, Math.ceil(ids.length / 4))).filter((id) => km.get(id)! < minKm); least = true; }
  const ctrlChg = new Map<number, number>();
  for (let y = o.first; y <= o.last; y++) {
    const a = control.reduce((n, id) => n + sum(injured.get(id), y - w, y - 1), 0), b = control.reduce((n, id) => n + sum(injured.get(id), y + 1, y + w), 0);
    ctrlChg.set(y, pct(a, b));
  }
  const rows: LaneEffectRow[] = [];
  for (const id of ids) {
    let year = 0, km = 0;
    for (const r of lanes[id] ?? []) if (yr(r) >= o.first && yr(r) <= o.last && (Number(r[1]) || 0) > km) { year = yr(r); km = Number(r[1]); }
    if (km < minKm) continue;
    const pre = sum(injured.get(id), year - w, year - 1), post = sum(injured.get(id), year + 1, year + w);
    if (pre < minPre) continue;
    const chg = pct(pre, post), c = ctrlChg.get(year);
    // No comparison for that year (no neighborhood went without a lane, or none had injuries): no row.
    if (c == null || !Number.isFinite(c) || !Number.isFinite(chg)) continue;
    rows.push({ id, year, km: Math.round(km * 10) / 10, pre, post, chg, ctrlChg: c, diff: chg - c });
  }
  rows.sort((a, b) => b.km - a.km || a.id.localeCompare(b.id));
  const better = rows.filter((r) => r.diff < 0).length;
  return { rows, control: control.length, least, median: medianOf(rows.map((r) => r.diff)), better };
}
