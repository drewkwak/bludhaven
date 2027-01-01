// Names people call places by ("near Grand Central", "Stuy Town", "the Empire State Building"), from the
// placenames set: landmarks, parks and named buildings, each with a point and, where it has one, its
// lot or the lots of its complex. Read lazily (the file is large), only once a typed name is no
// neighborhood, ZIP or address.
import type { Boot } from "./boot";
import { loadManifest, type Places } from "./data";
import { pubJson } from "./pub";
import { isResidentialNta } from "./view";
import { blockOf, type BlockFile } from "@bludhaven/schema/building";

export type PlaceName = {
  n: string;
  k: string;
  x: number;
  y: number;
  b?: string | number;
  lots?: (string | number)[];
  bb?: [number, number, number, number];
  a?: string[];
  s: string;
};
export type NameIndex = Map<string, PlaceName[]>;

/** A name as the index keys it: capitals, punctuation to spaces, and a leading "The" dropped. */
export const normName = (s: string) =>
  s
    .toUpperCase()
    // "Patrick's" and "Patricks" read the same.
    .replace(/['’]/g, "")
    .replace(/[^A-Z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^THE /, "");

/**
 * A name's short form in brackets, and the name without it: "Museum of Modern Art (Moma)" is also
 * "Moma" and "Museum of Modern Art". A bracket holding a number or a single letter is no name.
 */
export function inParens(n: string): string[] {
  const m = /^(.+?)\s*\(([^)]+)\)\s*$/.exec(n);
  if (!m || /\d/.test(m[2]!) || m[2]!.replace(/[^a-z]/gi, "").length < 3) return [];
  return [m[1]!, m[2]!];
}

/** Every place by its name and by each of its short names. */
export function indexNames(places: readonly PlaceName[]): NameIndex {
  const by: NameIndex = new Map();
  for (const p of places)
    for (const n of [p.n, ...(p.a ?? []), ...inParens(p.n)]) {
      const key = normName(n);
      if (!key) continue;
      const list = by.get(key);
      if (list) {
        if (!list.includes(p)) list.push(p);
      } else by.set(key, [p]);
    }
  return by;
}

const far = (p: PlaceName, at: readonly [number, number]) => (p.x - at[0]) ** 2 + ((p.y - at[1]) / 0.76) ** 2;

/** The place a name is, by its whole name or a short name; of several with one name, the nearest `near` (the map's centre), else the first. */
export function findName(name: string, index: NameIndex, near?: readonly [number, number]): PlaceName | undefined {
  const list = index.get(normName(name));
  if (!list?.length) return undefined;
  return near ? [...list].sort((a, b) => far(a, near) - far(b, near))[0] : list[0];
}

/**
 * The place a phrase starts with, and the words after it: "the Empire State Building at night" is
 * the Empire State Building, with "at night" still part of the question (QA-229). The longest
 * leading run of words that is a name wins, so no list of trailing words is needed.
 */
export function findLeading(phrase: string, index: NameIndex, near?: readonly [number, number]): { place: PlaceName; name: string; extra: string } | undefined {
  const words = phrase.trim().split(/\s+/).filter(Boolean);
  for (let n = words.length; n >= 1; n--) {
    const name = words.slice(0, n).join(" ");
    if (normName(name).replace(/[^A-Z]/g, "").length < 3) break;
    // The names that start with the words before a looser reading of them: "Washington Square" is
    // Washington Square Park, never a place called Washington (QA-288).
    const place = findName(name, index, near) ?? leadingPlace(name, index) ?? looseName(name, index, near);
    if (place) return { place, name, extra: words.slice(n).join(" ") };
  }
  return undefined;
}

/**
 * What the index's names share, read from the names themselves: the last words that end many of
 * them ("Houses" ends hundreds of housing developments), and each name by its leading words and last word.
 */
interface NameShape { tails: Set<string>; leads: Map<string, string | null> }
const shapes = new WeakMap<NameIndex, NameShape>();
const TAIL_MIN = 20;
function shapeOf(index: NameIndex): NameShape {
  const known = shapes.get(index);
  if (known) return known;
  const ends = new Map<string, number>();
  const leads = new Map<string, string | null>();
  const near = (a: string, b: string) => {
    const [p, q] = [index.get(a)![0]!, index.get(b)![0]!];
    return Math.abs(p.x - q.x) <= CLUSTER && Math.abs(p.y - q.y) <= CLUSTER;
  };
  for (const key of index.keys()) {
    const ws = key.split(" ");
    if (ws.length > 1) ends.set(ws.at(-1)!, (ends.get(ws.at(-1)!) ?? 0) + 1);
    // By its leading words and its last word: "QUEENSBRIDGE|HOUSES" is Queensbridge North Houses.
    for (let n = 1; n < ws.length - 1; n++) {
      const lead = `${ws.slice(0, n).join(" ")}|${ws.at(-1)}`;
      // Names far apart that share the lead are no one place: "Trinity … Church" is many churches.
      const had = leads.get(lead);
      if (had === undefined) leads.set(lead, key);
      else if (had && !near(had, key)) leads.set(lead, null);
    }
  }
  const shape = { tails: new Set([...ends].filter(([, c]) => c >= TAIL_MIN).map(([w]) => w)), leads };
  shapes.set(index, shape);
  return shape;
}

/** The last words that end many of the index's names ("Houses", "Plaza", "Towers"). */
export const nameTails = (index: NameIndex): ReadonlySet<string> => shapeOf(index).tails;

/** Degrees (about 600 m): the places a name starts are one spot when all are this close. */
const CLUSTER = 0.006;

/**
 * The place the start of a name stands for, when every name that starts so is in one spot:
 * "Washington Square" is Washington Square Park, with its playgrounds and the hotel beside it. The
 * park when there is one, else one with a lot. Two words or more.
 */
export function leadingPlace(name: string, index: NameIndex): PlaceName | undefined {
  const q = normName(name);
  if (!q.includes(" ")) return undefined;
  const ps = [...new Set([...index].filter(([k]) => k.startsWith(`${q} `)).flatMap(([, v]) => v))];
  const f = ps[0];
  if (!f || ps.some((p) => Math.abs(p.x - f.x) > CLUSTER || Math.abs(p.y - f.y) > CLUSTER)) return undefined;
  return ps.find((p) => p.k === "park") ?? ps.find((p) => lotOfName(p)) ?? f;
}

/**
 * A name typed the everyday way: "Breukelen Houses" for the index's "Breukelen", "Queensbridge
 * Houses" for "Queensbridge North Houses" (QA-228). The last word must be one that ends many names
 * of the index, and the words before it a name or the start of one.
 */
export function looseName(name: string, index: NameIndex, near?: readonly [number, number]): PlaceName | undefined {
  const ws = normName(name).split(" ");
  if (ws.length < 2) return undefined;
  const { tails, leads } = shapeOf(index);
  if (!tails.has(ws.at(-1)!)) return undefined;
  const head = ws.slice(0, -1).join(" ");
  const exact = findName(head, index, near);
  if (exact) return exact;
  const key = leads.get(`${head}|${ws.at(-1)}`);
  return key ? findName(key, index, near) : undefined;
}

/**
 * The text with every place name in it blanked, longest first, two words or more: a word inside a
 * place's name is part of that name, not a word of the question ("Breukelen Houses" is a NYCHA
 * development, never auction houses; QA-228).
 */
export function withoutNames(text: string, index: NameIndex, longest = 6): string {
  const words = text.split(/\s+/).filter(Boolean);
  const keep = words.map(() => true);
  for (let n = Math.min(longest, words.length); n >= 2; n--)
    for (let i = 0; i + n <= words.length; i++) {
      if (!keep.slice(i, i + n).every(Boolean)) continue;
      const span = words.slice(i, i + n).join(" ");
      if (index.has(normName(span)) || looseName(span, index)) for (let j = i; j < i + n; j++) keep[j] = false;
    }
  return words.filter((_, i) => keep[i]).join(" ");
}

/** The place the text names and nothing else ("Empire State Building", "Breukelen Houses"; QA-233, QA-237). */
export async function wholeName(text: string, boot: Boot): Promise<PlaceName | undefined> {
  const index = await loadNames(boot);
  const lead = index ? findLeading(text.trim(), index) : undefined;
  return lead && !lead.extra.replace(/[^a-z0-9]+/gi, "") ? lead.place : undefined;
}

/**
 * A building a question names by its own name ("my apartment in Stuy Town", "at the Empire State
 * Building"): the longest name leading the words after "in", "at", "of" or "for", with its lot.
 */
export function namedLotOf(q: string, index: NameIndex): { bbl: string; name: string } | undefined {
  for (const m of q.matchAll(NAMED_AFTER)) {
    const lead = findLeading(m[1]!, index);
    const bbl = lead ? lotOfName(lead.place) : undefined;
    if (bbl) return { bbl, name: lead!.name };
  }
  return undefined;
}
const NAMED_AFTER = /\b(?:at|in|of|for|near|by|around|outside)\s+(?:the\s+)?([a-z0-9][^,?.!;]*)/gi;
/** A place a question names by its own name anywhere after "at", "near", "in" ("meeting a friend at Grand Central tonight"). */
export function namedPlaceOf(q: string, index: NameIndex): { place: PlaceName; name: string } | undefined {
  for (const m of q.matchAll(NAMED_AFTER)) {
    const lead = findLeading(m[1]!, index);
    if (lead) return { place: lead.place, name: lead.name };
  }
  return undefined;
}

/** The lot a named place opens: its own, else the first of its complex. */
export const lotOfName = (p: PlaceName): string | undefined => {
  const b = p.b ?? p.lots?.[0];
  return b == null ? undefined : String(b);
};

/** The census tract whose centre is nearest a point, among tracts where people live (not a park's own tract). */
export function nearestTract(at: readonly [number, number], places: Places): string | undefined {
  let best: string | undefined;
  let d = Infinity;
  for (const [id, t] of Object.entries(places.tract)) {
    if (!isResidentialNta(t[1])) continue;
    const e = (t[3] - at[0]) ** 2 + ((t[4] - at[1]) / 0.76) ** 2;
    if (e < d) [best, d] = [id, e];
  }
  return best;
}

let loaded: Promise<NameIndex | undefined> | undefined;
/** The index of place names, read once; undefined where the set isn't published. */
export function loadNames(boot: Pick<Boot, "root" | "datasets">): Promise<NameIndex | undefined> {
  if (!boot.root.datasets.placenames) return Promise.resolve(undefined);
  loaded ??= (async () => {
    const m = await loadManifest(boot.root, boot.datasets, "placenames");
    const f = m?.files?.index;
    if (!f) return undefined;
    return indexNames((await pubJson<{ places: PlaceName[] }>(f)).places ?? []);
  })().catch(() => {
    loaded = undefined;
    return undefined;
  });
  return loaded;
}

/** The census tract a named place is in: its lot's, where it has one, else the nearest to its point where people live. */
export async function tractOfName(p: PlaceName, boot: Boot, places: Places): Promise<string | undefined> {
  const bbl = lotOfName(p);
  if (bbl && boot.root.datasets.buildings) {
    const m = await loadManifest(boot.root, boot.datasets, "buildings").catch(() => undefined);
    const block = m?.files?.lots
      ? await pubJson<BlockFile>(`${m.files.lots}${blockOf(bbl)}.json`).catch(() => null)
      : null;
    const t = block?.lots[bbl]?.t;
    if (t && places.tract[t]) return t;
  }
  return nearestTract([p.x, p.y], places);
}
