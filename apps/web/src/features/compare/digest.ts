// What a compare view says before its numbers: which rows really differ, which way each section
// leans, and the few plain sentences per place that matter most. Pure, so it is tested without data
// and works for any preset: it reads only rows, cells, verdicts and polarity.
import { count } from "@bludhaven/schema/format";
import {
  better,
  rowVerdict,
  timesText,
  type Cell,
  type Verdict,
} from "./resolve";

export interface DigestRow {
  def: { id: string; label: string; polarity: "worse" | "better" | "neutral" };
  cells: (Cell | null)[];
}
export interface Outcome {
  vd: Verdict | null;
  win: number | null;
  differs: boolean;
}

/** A row differs when the gap beats chance; ties, same-area rows and rows with nothing stay quiet. */
export function outcome(r: DigestRow): Outcome {
  const vd = rowVerdict(r.cells);
  const win = vd ? better(vd, r.def.polarity) : null;
  return { vd, win, differs: vd?.kind === "apart" };
}

export type Mark =
  | { kind: "lean"; who: number; wins: number; of: number }
  | { kind: "mixed" }
  | { kind: "even" }
  | { kind: "none" };

/** Which way a section leans for two places: the one ahead on most of its differing rows. */
export function sectionMark(rows: DigestRow[], entities: number): Mark {
  if (entities !== 2) return { kind: "none" };
  const wins = [0, 0];
  let judged = 0;
  for (const r of rows) {
    const o = outcome(r);
    if (o.vd && o.vd.kind !== "none" && o.vd.kind !== "same-area") judged++;
    if (o.win != null) wins[o.win]!++;
  }
  if (!judged) return { kind: "none" };
  const [a, b] = wins as [number, number];
  if (!a && !b) return { kind: "even" };
  if (a && b && Math.abs(a - b) <= 1) return { kind: "mixed" };
  const who = a > b ? 0 : 1;
  return { kind: "lean", who, wins: Math.max(a, b), of: a + b };
}

const lower = (label: string) =>
  /^[A-Z0-9]{2,}/.test(label)
    ? label
    : label.charAt(0).toLowerCase() + label.slice(1);
const rateText = (v: number) =>
  v >= 100
    ? count(v)
    : v >= 10
      ? v.toFixed(0)
      : v >= 1
        ? v.toFixed(1)
        : v === 0
          ? "0"
          : v.toFixed(2);

export interface Highlight {
  tone: "worse" | "better";
  text: string;
  href: string | null;
  weight: number;
}

const homesText = (n: number | null) =>
  n ? ` across ${count(n)} ${n === 1 ? "home" : "homes"}` : "";
/** "3.2 times as many", "40% more": how much higher the higher rate is. */
const moreText = (times: number, what: string) =>
  times >= 1.95
    ? `${timesText(times).replace(" as many", "")} as many ${what}`
    : `${timesText(times)} ${what}`;

/**
 * The sentences for place `i` against the other place: where it is clearly worse, then where it is
 * clearly better, widest gaps first. A building's own records are counts ("19 HPD violations in the
 * last 12 months across 8 homes; B has none"); an area's figures are rates ("2.1 times as many felony
 * complaints nearby as at B (79 against 37 per 1,000 residents)").
 */
export function highlights(
  rows: DigestRow[],
  titles: string[],
  i: number,
  max = { worse: 3, better: 2 },
): Highlight[] {
  if (titles.length !== 2) return [];
  const j = 1 - i;
  const other = titles[j]!;
  const out: Highlight[] = [];
  for (const r of rows) {
    const o = outcome(r);
    if (o.win == null || o.vd?.kind !== "apart") continue;
    const a = r.cells[i],
      b = r.cells[j];
    if (!a || !b || a.v == null || b.v == null) continue;
    const tone: Highlight["tone"] = o.win === i ? "better" : "worse";
    const what = lower(r.def.label);
    const more = o.vd.hi === i;
    const times = o.vd.times;
    let text: string;
    if (a.grain === "lot") {
      const sizes =
        a.base &&
        b.base &&
        Math.max(a.base, b.base) / Math.min(a.base, b.base) >= 1.5;
      const per =
        sizes && Number.isFinite(times)
          ? `, ${timesText(times).replace(" as many", "")} the rate per home`.replace(
              /(\d+)% more the rate/,
              "$1% more per home",
            )
          : "";
      text = `${a.v ? count(a.v) : "No"} ${what} in the last 12 months${a.v ? homesText(sizes ? a.base : null) : ""}; ${other} has ${b.v ? count(b.v) : "none"}${b.v ? homesText(sizes ? b.base : null) : ""}${more ? per : ""}`;
    } else {
      const unit = a.denom ? ` per 1,000 ${a.denom}` : "";
      const pair =
        a.per != null && b.per != null
          ? ` (${rateText(a.per)} against ${rateText(b.per)}${unit})`
          : "";
      text = !Number.isFinite(times)
        ? more
          ? `${capital(what)} nearby, and none at ${other}`
          : `No ${what} nearby; ${other} has some`
        : more
          ? `${capital(moreText(times, what))} nearby ${times >= 1.95 ? "as" : "than"} at ${other}${pair}`
          : `Fewer ${what} nearby than at ${other}${pair}`;
    }
    out.push({
      tone,
      text,
      href: a.href,
      weight: Number.isFinite(times) ? times : 100,
    });
  }
  const pick = (t: Highlight["tone"], n: number) =>
    out
      .filter((h) => h.tone === t)
      .sort((x, y) => y.weight - x.weight)
      .slice(0, n);
  return [...pick("worse", max.worse), ...pick("better", max.better)];
}
const capital = (s: string) =>
  /^[A-Z0-9]{2,}/.test(s) ? s : s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Three or more homes, every pair against every other. score(i, j) counts the measures that clearly
 * favor i (a) and j (b). A home that reads better than each of the others is named as best; with
 * none, each home lists the ones it beats.
 */
export function tournament(n: number, score: (i: number, j: number) => { a: number; b: number }) {
  const beats: number[][] = Array.from({ length: n }, () => []);
  const pairs: { i: number; j: number; win: number | null; of: number; by: number }[] = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const { a, b } = score(i, j);
    const win = a === b ? null : a > b ? i : j;
    if (win != null) beats[win]!.push(win === i ? j : i);
    pairs.push({ i, j, win, of: a + b, by: Math.max(a, b) });
  }
  const best = n > 1 ? beats.findIndex((x) => x.length === n - 1) : -1;
  return { pairs, beats, best: best >= 0 ? best : null };
}
