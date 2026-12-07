// Slips of the fingers in a stacked search ("low inocme neighborhoods", "ric hneighborhoods"): a
// word the chain reader doesn't know is put back to the one word it reads as a slip of (a letter
// dropped, two swapped, one held twice; lib/plan/words), and a letter typed across a space goes
// back to its word. A changed letter is how one real word becomes another, so it is left alone, except
// in a borough's name.
import { nearest, slip } from "./plan/words";
import { AREAS, BOROUGHS, GRAINS, KNOWN, MEASURES, NORMS, RISKY, RULED, RULES, UNHELD } from "./chainWords";

let vocab: Set<string> | undefined;

/** Every word the chain reader's patterns spell out, and the filler words it carries. */
function words(): Set<string> {
  if (vocab) return vocab;
  const sources = [
    ...MEASURES.map(([re]) => re.source),
    ...RULED.map(([re]) => re.source),
    ...RULES.map(([re]) => re.source),
    ...NORMS.map(([re]) => re.source),
    ...GRAINS.map(([re]) => re.source),
    ...BOROUGHS.map(([re]) => re.source),
    AREAS.source,
    RISKY.source,
    UNHELD.source,
  ];
  vocab = new Set([...KNOWN, ...SPELLED, ...sources.flatMap((s) => s.toLowerCase().match(/[a-z]{3,}/g) ?? [])]);
  whole = sources.map((src) => new RegExp(`^(?:${src})$`));
  return vocab;
}

/** Words the patterns hold only in pieces ("neighbou?rhoods?"), spelled out whole. */
const SPELLED = (
  "neighborhood neighborhoods neighbourhoods zip zips codes code tracts tract census areas places boroughs " +
  "brooklyn bronx queens manhattan staten island complaints complaint violations evictions eviction income " +
  "rent rents trees crashes collisions shootings robberies burglaries assaults felony restaurants grades " +
  "licenses inspections sightings noise heat bars rats crime calls fires conversions wealthy rich poor"
).split(" ");

let whole: RegExp[] = [];
const seen = new Map<string, boolean>();

/** A word the reader reads: in the word list, or a whole match of one of its patterns. */
function known(w: string): boolean {
  if (w === "" || /\d/.test(w) || words().has(w)) return true;
  let k = seen.get(w);
  if (k === undefined) {
    k = whole.some((re) => re.test(w));
    seen.set(w, k);
  }
  return k;
}

/** One word put back, when it reads as a slip of exactly one known word. */
function fixWord(w: string): string {
  if (known(w)) return w;
  const near = nearest(w, words());
  if (near !== undefined && slip(w, near)) return near;
  // Two letters swapped in a short word ("hihg"), which the nearest-word distance counts as two slips.
  const swaps = new Set(
    Array.from({ length: Math.max(0, w.length - 1) }, (_, i) => i).flatMap((i) => {
      const x = w.slice(0, i) + (w[i + 1] ?? "") + (w[i] ?? "") + w.slice(i + 2);
      return x !== w && words().has(x) ? [x] : [];
    }),
  );
  if (swaps.size === 1) return [...swaps][0] ?? w;
  return boroughSlip(w) ?? w;
}

/** A borough's name with one letter changed ("brooklin"): only these long names, where it can't be another word (QA-473). */
const BORO_NAMES = ["brooklyn", "manhattan", "queens", "staten", "island", "bronx"];
function boroughSlip(w: string): string | undefined {
  const one = (a: string) => a.length === w.length && Array.from(a).filter((c, i) => c !== w[i]).length === 1;
  return w.length >= 6 ? BORO_NAMES.find(one) : undefined;
}

/** A letter typed across a space: "ric hneighborhoods" → "rich neighborhoods". */
function across(a: string, b: string): [string, string] | undefined {
  if ((known(a) && known(b)) || /\d/.test(a + b)) return undefined;
  const left: [string, string] = [a.slice(0, -1), a.slice(-1) + b];
  const right: [string, string] = [a + b.slice(0, 1), b.slice(1)];
  for (const [x, y] of [left, right]) if (x && y && known(x) && known(y)) return [x, y];
  return undefined;
}

/** The words with slips put back; `t` is the reader's normalized text (" low income … "). */
export function mend(t: string): string {
  const ws = t.trim().split(" ");
  for (let i = 0; i + 1 < ws.length; i++) {
    const got = across(ws[i] ?? "", ws[i + 1] ?? "");
    if (got) [ws[i], ws[i + 1]] = got;
  }
  return ` ${ws.map(fixWord).join(" ")} `;
}
