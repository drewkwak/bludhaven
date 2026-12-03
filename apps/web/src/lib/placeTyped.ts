// The places a search box's text names or is on its way to naming ("bedford-stuy", "williamsb",
// "hells kit", "uws"), so the dropdown shows the place above any business with the words in its name
// By the city's own names and the nicknames the parser knows, never per word.
import type { Places } from "./data";
import { editsBetween } from "./edits";
import { ALIASES } from "./parse";

export interface PlaceTyped {
  /** What the row says: "Bedford-Stuyvesant". */
  name: string;
  kind: "Neighborhood" | "Borough" | "Compare";
  /** The text Enter submits, which the parser reads as this place. */
  go: string;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
/** Hyphen, apostrophe and space variants read the same: "bed-stuy", "bed stuy", "bedstuy"; "hells", "hell's". */
const loose = (s: string) => norm(s).replace(/ /g, "");

/** A compare word between places: "vs", "versus", "compared to", "compare with". */
const VS_WORD = /\s+(?:vs\.?|versus|compared?\s+(?:to|with))\s+/i;
const VS = /^(.*\S)\s+(?:vs\.?|versus|compared?\s+(?:to|with))\s+(\S.*)$/i;

/** At least this many letters typed before a prefix counts: "bed" is too little, "bedf" is a start. */
const MIN_PREFIX = 4;
/** Letters typed before a slip is forgiven: "harlme" is Harlem, "harl" is too little to tell. */
const SLIP_MIN = 6;

interface Entry {
  key: string;
  name: string;
  kind: PlaceTyped["kind"];
  go: string;
}
let built: { of: Places; entries: Entry[] } | undefined;
function entries(p: Places): Entry[] {
  if (built?.of === p) return built.entries;
  const out: Entry[] = [];
  for (const [name] of Object.values(p.borough)) out.push({ key: loose(name), name, kind: "Borough", go: name });
  // An NTA joins neighborhoods with hyphens and adds a side in brackets ("Bedford-Stuyvesant (East)",
  // "SoHo-Little Italy-Hudson Square"). Each neighborhood in it is found by its own name, and the row
  // says what Enter opens: the one NTA it is in ("soho" shows SoHo-Little Italy-Hudson Square), or the
  // neighborhood itself when it spans several, which the parser opens together ("Upper West Side").
  const wholes = new Map<string, { part: string; in: Set<string> }>();
  for (const [name] of Object.values(p.nta)) {
    const whole = name.replace(/\s*\([^)]*\)/g, "").trim();
    for (const part of new Set([whole, ...whole.split(/-(?=[A-Z])/)])) {
      const n = part.trim();
      if (n.length <= 2) continue;
      const w = wholes.get(loose(n)) ?? wholes.set(loose(n), { part: n, in: new Set() }).get(loose(n))!;
      w.in.add(whole);
    }
  }
  for (const [key, w] of wholes) {
    const go = w.in.size === 1 ? [...w.in][0]! : w.part;
    out.push({ key, name: go, kind: "Neighborhood", go });
  }
  // Nicknames, each named by the place it stands for ("UWS" shows as Upper West Side).
  for (const [nick, full] of Object.entries(ALIASES)) {
    const target = out.find((e) => e.key === loose(full));
    if (target) out.push({ ...target, key: loose(nick) });
  }
  built = { of: p, entries: out };
  return out;
}

/**
 * The places the text names, or starts to name, best first: an exact name or nickname, then names the
 * text is the start of, shortest first. Nothing for text that names no place.
 */
export function placesTyped(text: string, places: Places | undefined, max = 3): PlaceTyped[] {
  if (!places) return [];
  // "Williamsburg vs bu": the place after the compare word is completed, the words before it kept.
  // Nothing yet after the compare word: no row, so a pick can't drop the comparison typed so far.
  if (/\s(?:vs\.?|versus|compared?\s+(?:to|with))\s*$/i.test(text)) return [];
  const vs = VS.exec(text);
  if (vs) {
    const [, head, tail] = vs;
    return placesTyped(tail!, places, max)
      .filter((p) => loose(p.go) !== loose(head!.split(VS_WORD).at(-1)!))
      .map((p) => ({ name: `${head} vs ${p.name}`, kind: "Compare", go: `${head} vs ${p.go}` }));
  }
  const t = loose(text);
  if (t.length < 2 || /^\d/.test(t)) return [];
  const found: { e: Entry; rank: number }[] = [];
  for (const e of entries(places)) {
    if (e.key === t) found.push({ e, rank: 0 });
    else if (t.length >= MIN_PREFIX && e.key.startsWith(t)) found.push({ e, rank: 1 + e.key.length / 100 });
  }
  // Nothing named or started: a whole name typed with a slip ("co-op cty", "harlme"), when one name is
  // nearest. Six letters or more, one slip up to seven and two after, as for building names.
  if (!found.length && t.length >= SLIP_MIN) {
    const max = t.length <= 7 ? 1 : 2;
    let best = max + 1;
    let near: Entry[] = [];
    for (const e of entries(places)) {
      const d = editsBetween(t, e.key, max);
      if (d < best) [best, near] = [d, [e]];
      else if (d === best && d <= max) near.push(e);
    }
    if (best <= max && new Set(near.map((e) => e.go)).size === 1) found.push({ e: near[0]!, rank: 2 });
  }
  found.sort((a, b) => a.rank - b.rank);
  const out: PlaceTyped[] = [];
  for (const { e } of found) {
    if (out.some((o) => o.go === e.go)) continue;
    out.push({ name: e.name, kind: e.kind, go: e.go });
    if (out.length >= max) break;
  }
  return out;
}
