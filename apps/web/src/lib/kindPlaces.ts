// "Laundromats in Astoria", "libraries near Grand Central", "parks in the Bronx": a kind of place in an
// area, answered as numbered dots with a card for each (ADR 0030: a list of places draws as dots).
// One mechanism over every set that publishes points with names. A source offers kinds read from its
// own data (DCWP's license categories, the place-name index's kinds and the words in its names), so a
// new category or place name answers with no change here. Restaurants keep their own answer, which
// carries grades.
import { m as msg } from "../paraglide/messages.js";
import type { BusinessIndex, KindEntry, KindRow } from "@bludhaven/schema/businesses";
import type { FacilitySet } from "@bludhaven/schema/facilities";
import type { Boot } from "./boot";
import { loadManifest, type Places } from "./data";
import { KIND_WORDS as EVERYDAY_WORDS, kindAsked, pinView } from "./kinds";
import { loadNames, type NameIndex, type PlaceName } from "./namedPlaces";
import { pubJson } from "./pub";
import { titleCase } from "../features/place/failing";

/** One place in the answer: a dot, a row and the card under it. */
export interface KindPlace {
  id: string;
  name: string;
  /** The row's second line: an address or what the place is. */
  sub: string;
  lon: number;
  lat: number;
  /** Lines of the card opened under the row. */
  lines: string[];
  link?: { href: string; label: string };
  /** The census tract it sits in, once placed in an area. */
  tract?: string;
}

/** What a question asks for: a source and its key there, and the words to call it by. */
export interface KindMatch {
  source: "dcwp" | "facility" | "kind" | "name";
  key: string;
  /** Plural, as a title: "Laundries", "Libraries". */
  label: string;
  /** A caveat the list needs ("licensed dealers only"). */
  gap?: string;
}

/** The area asked about, as a test on a point. */
export type Area =
  | { kind: "nta"; ids: string[] }
  | { kind: "borough"; name: string }
  | { kind: "tract"; id: string }
  | { kind: "near"; center: [number, number]; m: number };

const PREP = /\s+(?:in|near|around|by|close to|within walking distance of)\s+/i;
/** Words that are a measure or no kind of place at all: "rent in Astoria", "things to do in Harlem". */
const NOT_KINDS = new Set([
  "rent",
  "rents",
  "crime",
  "crimes",
  "rat",
  "rats",
  "noise",
  "complaint",
  "complaints",
  "building",
  "buildings",
  "apartment",
  "apartments",
  "home",
  "homes",
  "house",
  "houses",
  "neighborhood",
  "neighborhoods",
  "neighbourhood",
  "area",
  "areas",
  "place",
  "places",
  "thing",
  "things",
  "stuff",
  "people",
  "life",
  "street",
  "streets",
  "block",
  "blocks",
  "unit",
  "units",
  "room",
  "rooms",
  "change",
  "changes",
  "news",
  "event",
  "events",
  "flood",
  "flooding",
  "fire",
  "fires",
  "heat",
  "violation",
  "violations",
  "permit",
  "permits",
  "sale",
  "sales",
  "price",
  "prices",
  "restaurant",
  "restaurants",
  "food",
  "eviction",
  "evictions",
  "landlord",
  "landlords",
  "owner",
  "owners",
  "subway",
  "subways",
  "train",
  "trains",
  "bus",
  "buses",
  "tree",
  "trees",
  "parking",
  "traffic",
  "crash",
  "crashes",
  "shooting",
  "shootings",
  "murder",
  "murders",
  "camera",
  "cameras",
  "restroom",
  "restrooms",
  "bathroom",
  "bathrooms",
  "toilet",
  "toilets",
  "pantry",
  "pantries",
  "shelter",
  "shelters",
  "wifi",
  "clinic",
  "clinics",
  "it",
  "this",
  "that",
  "there",
  "here",
  "everything",
  "anything",
]);
const STOP = new Set([
  "the",
  "a",
  "an",
  "any",
  "some",
  "all",
  "every",
  "are",
  "is",
  "there",
  "where",
  "what",
  "which",
  "show",
  "me",
  "list",
  "find",
  "good",
  "best",
  "nearest",
  "closest",
  "open",
  "public",
  "free",
  "cheap",
  "of",
  "my",
  "to",
  "get",
  "can",
  "i",
  "do",
  "you",
  "know",
]);

/** "libraries" → "library", "churches" → "church", "parks" → "park". */
export const singular = (w: string) =>
  w
    .replace(/ies$/, "y")
    .replace(/(ch|sh|x|ss)es$/, "$1")
    .replace(/(?<=[a-z]{3})s$/, "");

/**
 * The words naming the kind: those before the place ("public libraries in Astoria" → "libraries"),
 * with filler dropped. Undefined when the question names no area, or names a measure.
 */
export function kindWords(q: string): string[] | undefined {
  const m = PREP.exec(q);
  if (!m) return undefined;
  const raw = q
    .slice(0, m.index)
    .toLowerCase()
    .replace(/[^a-z' ]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  // A question about doing something there is no kind of place ("is it safe to walk", "how much to live").
  if (raw.some((w) => ASKING.has(w))) return undefined;
  const words = raw.filter((w) => !STOP.has(w));
  const head = words.at(-1);
  if (!head || NOT_KINDS.has(head) || NOT_KINDS.has(singular(head)) || words.length > 3) return undefined;
  // Plural ("laundromats"), one asked for ("a library near me", "the nearest pharmacy"), or a kind's
  // everyday name that has no plural ("daycare", "childcare").
  return head.endsWith("s") || raw.some((w) => ONE.has(w)) || isEveryday(words.join(" ")) ? words : undefined;
}
const ASKING = new Set([
  "is",
  "was",
  "how",
  "why",
  "when",
  "should",
  "does",
  "did",
  "will",
  "would",
  "safe",
  "walk",
  "live",
  "living",
  "move",
  "moving",
  "cost",
  "much",
  "many",
  "worth",
  "like",
  "go",
  "going",
  "happen",
  "happened",
]);
const ONE = new Set(["a", "an", "the", "any", "nearest", "closest"]);
let everyday: Set<string> | undefined;
const isEveryday = (w: string) => (everyday ??= new Set(EVERYDAY_WORDS.flatMap(([, ws]) => ws))).has(w);

const PLAIN_HEAD = /^(shop|store|spot|site|place|location|center|centre|office|business|venue|joint|option)$/;

/** How many places must carry a word in their names before the word reads as a kind ("Library"). */
const NAME_MIN = 3;

/** The kind a question asks for, from the sets that are published, or undefined. */
export async function kindMatch(q: string, boot: Boot): Promise<KindMatch | undefined> {
  const words = kindWords(q);
  if (!words) return undefined;
  const phrase = words.join(" ");
  const head = singular(words.at(-1)!);
  // Licensed businesses first: their categories carry the everyday words people use.
  const biz = boot.root.datasets.businesses ? await bizIndex(boot) : undefined;
  const k: KindEntry | undefined = biz ? kindAsked(phrase, biz.kinds) : undefined;
  if (k) {
    return { source: "dcwp", key: k[0], label: k[1], gap: pinView(k[1], []).gap };
  }
  // Then the city's facilities by type ("senior centers", "day care", "police precincts").
  const fac = boot.root.datasets.facilityplaces ? await facilities(boot) : undefined;
  const f = fac ? kindAsked(phrase, fac.kinds) : undefined;
  if (f) return { source: "facility", key: f[0], label: f[1] };
  const names = await loadNames(boot).catch(() => undefined);
  if (!names) return undefined;
  // A kind the place-name index files places under ("parks", "landmarks").
  const kinds = new Set<string>();
  for (const list of names.values()) for (const p of list) kinds.add(p.k);
  if (kinds.has(head) && head !== "place" && head !== "residential")
    return { source: "kind", key: head, label: plural(head) };
  // Else a word in places' own names ("libraries": every "… Library"). A plain word for any kind of
  // place under a word that names the kind ("tattoo shops", "polling sites") asks for that kind,
  // not for every place called a shop or a site.
  if (words.length > 1 && PLAIN_HEAD.test(head)) return undefined;
  if (head.length >= 4 && namedWith(names, head).length >= NAME_MIN)
    return { source: "name", key: head, label: plural(head) };
  return undefined;
}

const plural = (w: string) => {
  const p = /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : /(ch|sh|x|s)$/.test(w) ? `${w}es` : `${w}s`;
  return p.charAt(0).toUpperCase() + p.slice(1);
};

let bizIx: Promise<{ kinds?: KindEntry[]; dir: string } | undefined> | undefined;
async function bizIndex(boot: Boot) {
  bizIx ??= (async () => {
    const f = (await loadManifest(boot.root, boot.datasets, "businesses"))?.files;
    if (!f?.index || !f.kinds) return undefined;
    return { kinds: (await pubJson<BusinessIndex>(f.index)).kinds, dir: f.kinds };
  })().catch(() => {
    bizIx = undefined;
    return undefined;
  });
  return bizIx;
}

let facSet: Promise<FacilitySet | undefined> | undefined;
function facilities(boot: Boot) {
  facSet ??= (async () => {
    const f = (await loadManifest(boot.root, boot.datasets, "facilityplaces"))?.files;
    return f?.set ? pubJson<FacilitySet>(f.set) : undefined;
  })().catch(() => {
    facSet = undefined;
    return undefined;
  });
  return facSet;
}

const wordRe = (w: string) => new RegExp(`\\b${w}(e?s)?\\b`, "i");
/** Every place whose name holds the word, once each. */
function namedWith(names: NameIndex, word: string): PlaceName[] {
  const re = wordRe(word);
  const seen = new Set<PlaceName>();
  for (const list of names.values()) for (const p of list) if (re.test(p.n)) seen.add(p);
  return [...seen];
}

const KIND_WORDS: Record<string, string> = {
  park: "Park",
  recreation: "Recreation",
  landmark: "Landmark",
  school: "School",
  government: "Government",
  transportation: "Transportation",
  business: "Business",
};

/** Every place of the kind, citywide, with where each one is. */
export async function kindPlaces(m: KindMatch, boot: Boot): Promise<KindPlace[]> {
  if (m.source === "dcwp") {
    const ix = await bizIndex(boot);
    if (!ix) return [];
    const rows = await pubJson<KindRow[]>(`${ix.dir}${m.key}.json`);
    // Active licenses first, then by name; names and addresses as people write them, not in capitals.
    const sorted = [...rows].sort((a, b) => b[5] - a[5] || a[1].localeCompare(b[1], "en", { sensitivity: "base" }));
    return sorted.map((r) => ({
      id: r[0],
      name: titleCase(r[1]),
      // "4718 BROADWAY, Queens": the street from the license in capitals, the borough added after it.
      sub: r[2].split(", ").map(titleCase).join(", "),
      lon: r[3],
      lat: r[4],
      lines: [r[5] ? msg.app_biz_license_active() : msg.app_biz_license_lapsed()],
      link: { href: `/biz/${encodeURIComponent(r[0])}`, label: msg.app_biz_records_link() },
    }));
  }
  if (m.source === "facility") {
    const set = await facilities(boot);
    const at = set ? set.kinds.findIndex((k) => k[0] === m.key) : -1;
    if (!set || at < 0) return [];
    return set.rows
      .filter((r) => r[3] === at)
      .map((r, i) => ({
        id: `${m.key}:${i}`,
        name: titleCase(r[2]),
        sub: r[4]
          .split(", ")
          .map(titleCase)
          .join(", "),
        lon: r[0],
        lat: r[1],
        lines: [set.kinds[at]![1]],
      }));
  }
  const names = await loadNames(boot);
  if (!names) return [];
  const list =
    m.source === "kind"
      ? [...new Set([...names.values()].flat())].filter((p) => p.k === m.key)
      : namedWith(names, m.key);
  return list.map((p, i) => {
    const b = p.b ?? p.lots?.[0];
    return {
      id: `${p.n}:${i}`,
      name: p.n,
      sub: KIND_WORDS[p.k] ?? "",
      lon: p.x,
      lat: p.y,
      lines: p.lots && p.lots.length > 1 ? [msg.tpl_kp_lots({ n: String(p.lots.length) })] : [],
      link: b != null ? { href: `/b/${b}`, label: msg.tpl_kp_building_records() } : undefined,
    };
  });
}

/** The census tract whose centre is nearest a point (good enough to say which neighborhood it's in). */
function tractNear(lon: number, lat: number, places: Places): string | undefined {
  let best: string | undefined;
  let d = Infinity;
  for (const [id, t] of Object.entries(places.tract)) {
    const e = (t[3] - lon) ** 2 + ((t[4] - lat) / 0.76) ** 2;
    if (e < d) [best, d] = [id, e];
  }
  return best;
}

const metres = (a: [number, number], lon: number, lat: number) =>
  Math.hypot((a[0] - lon) * 84_300, (a[1] - lat) * 110_540);

/** The places inside the area, nearest the area's middle first when it has one. */
export function inArea(rows: readonly KindPlace[], area: Area, places: Places): KindPlace[] {
  const placed = (r: KindPlace) => ({ ...r, tract: tractNear(r.lon, r.lat, places) });
  if (area.kind === "near")
    return rows
      .filter((r) => metres(area.center, r.lon, r.lat) <= area.m)
      .sort((a, b) => metres(area.center, a.lon, a.lat) - metres(area.center, b.lon, b.lat))
      .map(placed);
  return rows.map(placed).filter(({ tract: t }) => {
    const row = t ? places.tract[t] : undefined;
    if (!row) return false;
    return area.kind === "nta"
      ? area.ids.includes(row[1])
      : area.kind === "tract"
        ? t === area.id
        : row[2] === area.name;
  });
}

/** A near-me or named-spot radius: about a ten-minute walk. */
export const NEAR_M = 800;

/**
 * The area a question asks about: the neighborhoods, borough or tract the query carries, else the
 * spot it names ("near Grand Central", an address), else none.
 */
export function areaOf(
  entities: readonly { kind: string; id: string }[],
  places: Places,
  spot?: [number, number],
): Area | undefined {
  // "Astoria" is one entity whose id joins its parts: "QN0101+QN0102+…".
  const ntas = entities.filter((e) => e.kind === "nta").flatMap((e) => e.id.split("+"));
  if (ntas.length) return { kind: "nta", ids: ntas };
  const boro = entities.find((e) => e.kind === "borough");
  const name = boro ? places.borough[boro.id]?.[0] : undefined;
  if (name) return { kind: "borough", name };
  const tract = entities.find((e) => e.kind === "tract");
  if (tract) return { kind: "tract", id: tract.id };
  return spot ? { kind: "near", center: spot, m: NEAR_M } : undefined;
}
