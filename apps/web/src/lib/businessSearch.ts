// Business search for ⌘K (ADR 0024). Loaded only once someone types, so the first view stays small.
// One names file per query: the file of the query's longest word's first two letters. Every word of
// the query must match a word of the name: as its start ("greenb" finds GREENBERG'S), as the whole
// word with a plural or possessive more or less ("bagel" finds BAGELS), or one letter off for long words.
// Spacing is forgiven both ways: "joespizza" finds JOE'S PIZZA and "blue bottle" BLUEBOTTLE.
import { nameKeys, nameWords, NAME_STOP, type NameEntry } from "@bludhaven/schema/businesses";
import type { DatasetManifest } from "@bludhaven/schema";

/** Words people add after a name that are not part of it: "greenberg's bagel health grade". */
const ASKED = new Set([
  "health",
  "grade",
  "grades",
  "rating",
  "ratings",
  "letter",
  "violation",
  "violations",
  "inspection",
  "inspections",
  "score",
  "scores",
  "record",
  "records",
  "complaint",
  "complaints",
  "license",
  "licenses",
  "licence",
  "dohmh",
  "dcwp",
  // A question around the name (QA-41): "is joe's pizza clean", "does greenberg's bagels have rats".
  "is",
  "are",
  "was",
  "were",
  "does",
  "do",
  "did",
  "has",
  "have",
  "had",
  "how",
  "hows",
  "what",
  "whats",
  "any",
  "it",
  "its",
  "there",
  "still",
  "ever",
  "clean",
  "cleanliness",
  "dirty",
  "sanitary",
  "unsanitary",
  "hygiene",
  "safe",
  "ok",
  "okay",
  "gross",
  "rats",
  "mice",
  "roaches",
  "cockroaches",
  "pests",
  "vermin",
  "pass",
  "passed",
  "fail",
  "failed",
  "closed",
  "shut",
]);

export interface BusinessHit {
  id: string;
  name: string;
  sub: string;
  tag: string;
  score: number;
  /** Every word typed is in the name: Enter can open it without a pick. */
  whole: boolean;
  /** Matches under the same name: a chain's locations. */
  branches: number;
  /** Every word typed is in the name, whether or not it is one location (a chain needs a street). */
  named: boolean;
  /** Words of the name the query left out ("due cafe" when "noi" was typed). */
  rest: number;
  /** A street or borough typed after the name matched this location's address ("carmine st"). */
  placed?: boolean;
}

/** Within one edit (insert, delete, change or swap two letters). */
function oneOff(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length)
    return (
      a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
    );
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

/** How well one typed word matches one name word: 3 exact, 2.8 an s off, 2 the start of it, 1.5 a plural off, 0.5 one letter off, 0 no. */
function wordScore(q: string, w: string, last: boolean): number {
  if (q === w) return 3;
  // A possessive or plural written the other way: "greenberg" for GREENBERG'S, "bagel" for BAGELS.
  if (q.length >= 3 && q.replace(/s$/, "") === w.replace(/s$/, "")) return 2.8;
  if (w.startsWith(q) && (last || q.length >= 3)) return 2;
  // Only a plural ending past the name word: "noisy" is not NOI (QA-193), "bagels" is BAGEL.
  if (q.startsWith(w) && w.length >= 3 && /^(s|es)$/.test(q.slice(w.length))) return 1.5;
  if (q.length >= 5 && w.length >= 4 && oneOff(q, w)) return 0.5;
  return 0;
}

/** The typed words, without the ones that ask about the business ("health grade"). */
export function queryWords(q: string): string[] {
  const ws = nameWords(q);
  const kept = ws.filter((w) => !ASKED.has(w));
  return kept.length ? kept : ws;
}

interface NameMatch {
  score: number;
  named: number;
  whole: boolean;
  placed: boolean;
  rest: number;
}

/**
 * The typed words cut where the name's words are cut: a word typed as two ("blue bottle" for
 * BLUEBOTTLE) is joined, and two typed as one ("joespizza" for JOE'S PIZZA, "dimsum" for DIM SUM)
 * are split. A sign's spacing is not the permit's, so people type either.
 */
export function fitWords(qs: readonly string[], ws: readonly string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < qs.length; i++) {
    const q = qs[i]!;
    const last = i === qs.length - 1;
    const next = qs[i + 1];
    if (next != null) {
      const glued = q + next;
      if (ws.some((w) => w === glued || (i + 1 === qs.length - 1 && w.startsWith(glued) && next.length >= 2))) {
        out.push(glued);
        i++;
        continue;
      }
    }
    if (q.length >= 4 && !ws.some((w) => wordScore(q, w, last) > 0)) {
      const run = splitAt(q, ws, last);
      if (run) {
        out.push(...run);
        continue;
      }
    }
    out.push(q);
  }
  return out;
}

/** The run of two to four name words that `q` spells without spaces (its start, when typed last). */
function splitAt(q: string, ws: readonly string[], last: boolean): string[] | null {
  for (let k = 0; k < ws.length - 1; k++) {
    if (!q.startsWith(ws[k]!)) continue;
    let glued = ws[k]!;
    for (let n = k + 1; n < Math.min(ws.length, k + 4); n++) {
      glued += ws[n]!;
      if (glued === q) return ws.slice(k, n + 1);
      if (last && glued.startsWith(q) && q.length > glued.length - ws[n]!.length) return [...ws.slice(k, n), q.slice(glued.length - ws[n]!.length)];
    }
  }
  return null;
}

/** One name's match to the typed words; null when a word is in neither the name nor the address. */
function matchName(typed: readonly string[], ws: readonly string[], where: readonly string[]): NameMatch | null {
  const qs = fitWords(typed, ws);
  let score = 0,
    named = 0,
    whole = true,
    ok = true,
    placed = false;
  const used = new Set<number>();
  qs.forEach((qw, qi) => {
    let best = 0,
      at = -1;
    ws.forEach((w, wi) => {
      if (used.has(wi)) return;
      const s = wordScore(qw, w, qi === qs.length - 1);
      if (s > best) {
        best = s;
        at = wi;
      }
    });
    if (best > 0) {
      score += best + (at === qi ? 0.25 : 0);
      named++;
      used.add(at);
      if (best < 1.5) whole = false;
    } else if (where.some((w) => wordScore(qw, w, qi === qs.length - 1) >= 1.5)) {
      // A street or borough typed after the name picks one branch: "starbucks bedford".
      score += 1;
      placed = true;
    } else if (NAME_STOP.has(qw)) whole = false;
    else ok = false;
  });
  if (!ok || named === 0) return null;
  // Fewer words left over is a closer name: "Greenberg's Bagels" before "Greenberg's Bagels & Deli Corp".
  const rest = Math.max(0, ws.filter((w) => !NAME_STOP.has(w)).length - used.size);
  return { score: score - 0.15 * rest, named, whole, placed, rest };
}

/**
 * The names one record goes by. A permit can cover several venues under one slash-joined name
 * ("INDIENNE / ELDER / APAS BAR" for a hotel's restaurants), and each venue is its own full name:
 * "elder" is the whole of one, not the second word of a longer one.
 */
export function venueNames(name: string): string[][] {
  const all = nameWords(name);
  const parts = name
    .split("/")
    .map(nameWords)
    .filter((p) => p.some((w) => /[a-z]/.test(w)));
  return parts.length > 1 ? [all, ...parts] : [all];
}

/**
 * A neighborhood typed with the name ("elder hudson yards"): how far a business is from it, 0 inside
 * it, in meters past its edge, or undefined when it is not around there.
 */
export type Near = (lon: number, lat: number) => number | undefined;

/**
 * Rank the rows of a names file against a query, best first. With `near`, only businesses in or
 * around that place, the closest first among equal names; a row with no place on the map is left out.
 */
export function rankBusinesses(q: string, rows: readonly NameEntry[], n = 8, near?: Near): BusinessHit[] {
  const qs = queryWords(q);
  if (!qs.length) return [];
  const out: BusinessHit[] = [];
  const dist = new Map<BusinessHit, number>();
  for (const [id, name, sub, tag, lon, lat] of rows) {
    const where = nameWords(sub);
    let m: NameMatch | null = null;
    for (const ws of venueNames(name)) {
      const k = matchName(qs, ws, where);
      if (k && (!m || k.score > m.score)) m = k;
    }
    if (!m) continue;
    let d = 0;
    if (near) {
      const got = lon != null && lat != null ? near(lon, lat) : undefined;
      if (got == null) continue;
      d = got;
    }
    const { score, whole, rest } = m;
    const placed = m.placed || !!near;
    // Several locations of a chain in the place still ask which; a street typed picks one.
    const hit: BusinessHit = { id, name, sub, tag, score, whole, named: whole, branches: m.placed ? 1 : 0, rest, placed };
    dist.set(hit, d);
    out.push(hit);
  }
  // A chain (Starbucks, Dunkin'): count the locations under the same name, and open none on Enter
  // until a street or borough says which.
  const key = (h: BusinessHit) => nameWords(h.name).join(" ");
  const counts = new Map<string, number>();
  for (const h of out) counts.set(key(h), (counts.get(key(h)) ?? 0) + 1);
  for (const h of out) {
    const c = counts.get(key(h)) ?? 1;
    if (c > 1 && !h.branches) h.whole = false;
    h.branches = c;
  }
  return out
    .sort(
      (a, b) =>
        b.score - a.score ||
        (dist.get(a) ?? 0) - (dist.get(b) ?? 0) ||
        a.name.length - b.name.length ||
        a.name.localeCompare(b.name) ||
        a.sub.localeCompare(b.sub),
    )
    .slice(0, n);
}

/** The names files to try, best first: the query's longest words' (a street typed after a name has its own). */
export function queryKeys(q: string): string[] {
  const ws = queryWords(q)
    .filter((w) => w.length >= 2 && !NAME_STOP.has(w))
    .sort((a, b) => b.length - a.length);
  return [...new Set(ws.flatMap((w) => nameKeys(w)))].slice(0, 3);
}

/**
 * Businesses whose name matches the query, best first; [] when the set isn't published. The
 * manifest and file readers are passed in, so this lazy chunk doesn't split them out of the main one.
 */
export async function searchBusinesses(
  q: string,
  manifest: () => Promise<DatasetManifest | undefined>,
  read: <T>(path: string) => Promise<T>,
  n = 8,
  near?: Near,
): Promise<BusinessHit[]> {
  if (q.trim().length < 3) return [];
  const keys = queryKeys(q);
  if (!keys.length) return [];
  const prefix = (await manifest())?.files?.names;
  if (!prefix) return [];
  for (const key of keys) {
    const rows = await read<NameEntry[]>(`${prefix}${key}.json`).catch(() => [] as NameEntry[]);
    const hits = rankBusinesses(q, rows, n, near);
    if (hits.length) return hits;
  }
  return [];
}

/** A name written in capitals, as it would be on a sign: GREENBERG'S BAGELS -> Greenberg's Bagels. */
export function businessTitle(name: string): string {
  if (/[a-z]/.test(name)) return name;
  const KEEP = new Set([
    "LLC",
    "NYC",
    "NY",
    "USA",
    "BBQ",
    "II",
    "III",
    "IV",
    "DCWP",
    "JFK",
    "LGA",
    "CVS",
    "KFC",
    "UPS",
    "AT&T",
    "T-MOBILE",
  ]);
  return name
    .split(/(\s+)/)
    .map((w) => {
      if (/^\s+$/.test(w) || KEEP.has(w.replace(/[.,]$/, ""))) return w;
      return w.toLowerCase().replace(/(^|[\s\-/(&.])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
    })
    .join("");
}

/** The tag in words: a restaurant's grade, or the DCWP category. */
export function tagText(tag: string): string {
  return tag === "A" || tag === "B" || tag === "C"
    ? `Grade ${tag}`
    : tag === "P"
      ? "Grade pending"
      : tag === "X"
        ? "Closed by DOHMH"
        : tag;
}
