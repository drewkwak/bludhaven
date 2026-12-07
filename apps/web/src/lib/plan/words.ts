// Words as the reader sees them: lower case, accents and punctuation gone, each with where it sits,
// so a pattern found in the text marks exactly the words it covers.

export interface Token {
  /** The word as normalized. */
  w: string;
  /** Where it starts and ends in the normalized text. */
  at: number;
  end: number;
}

export const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export function tokens(s: string): Token[] {
  const out: Token[] = [];
  for (const m of s.matchAll(/\S+/g)) out.push({ w: m[0], at: m.index, end: m.index + m[0].length });
  return out;
}

/** "libraries" → "library", "washes" → "wash", "shops" → "shop". */
export const stem = (w: string) =>
  w
    .replace(/ies$/, "y")
    .replace(/(ch|sh|x|ss)es$/, "$1")
    .replace(/(?<=[a-z]{3})s$/, "");

/** Edits (insert, delete, change, swap two neighbors) between two words, stopping past `max`. */
export function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    let best = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, d[i - 2]![j - 2]! + 1);
      d[i]![j] = v;
      best = Math.min(best, v);
    }
    if (best > max) return max + 1;
  }
  return d[a.length]![b.length]!;
}

/** How far a typed word may be from a known one: none under 5 letters, one under 8, else two. */
export const allowed = (w: string) => (w.length < 5 ? 0 : w.length < 8 ? 1 : 2);

/**
 * The one known word a typo is closest to, or undefined when none is near enough or two are equally
 * near (a guess between two words is no reading).
 */
export function nearest(w: string, known: Iterable<string>): string | undefined {
  const max = allowed(w);
  if (!max) return undefined;
  let best: string | undefined;
  let bestD = max + 1;
  let tie = false;
  for (const k of known) {
    if (Math.abs(k.length - w.length) > max || k[0] !== w[0]) continue;
    const d = distance(w, k, max);
    if (d < bestD) [best, bestD, tie] = [k, d, false];
    else if (d === bestD && k !== best) tie = true;
  }
  return best && !tie && bestD <= max ? best : undefined;
}

/**
 * Whether a typed word reads as a slip of the fingers on the way to `known`: a letter left out
 * ("bushwik"), letters in the wrong order ("evicitons", "restaraunt") or a key held twice ("safee").
 * A changed or added letter is how one real word becomes another ("election" and "eviction",
 * "garbage" and "garage", "paint" and "point"), so those are left unread for Ask to understand.
 */
export function slip(typed: string, known: string): boolean {
  if (typed.length < known.length) return true;
  const sorted = (w: string) => w.split("").sort().join("");
  if (typed.length === known.length) return sorted(typed) === sorted(known);
  return typed.replace(/(.)\1+/g, "$1") === known.replace(/(.)\1+/g, "$1");
}
