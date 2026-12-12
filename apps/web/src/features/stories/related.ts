// Which published stories a data page links to (RelatedStories.tsx). Each story in stories.json says the
// pages it fits (`on`), what it is about (`topics`) and, when it is about one part of the city, where
// (`areas`). A page says how much each topic matters to it from its own records: a restaurant cited
// for mice wants the pests story more than one that never was. The best fits win; a story published
// in the last few weeks gets a lift, so a new story about a topic takes over from an older one; and
// fits that are nearly as good take turns from page to page (by the page's own key), so one page
// always shows the same stories while thousands of pages share them out.
import type { StoryCard } from "./list";

/** The kinds of data page that show related stories. */
export const PAGE_KINDS = ["biz", "building", "place"] as const;
export type PageKind = (typeof PAGE_KINDS)[number];

/** What a story can be about. A new topic is added here, then tagged on stories and asked for by pages. */
export const TOPICS = [
  "restaurants",
  "pests",
  "heat",
  "housing",
  "energy",
  "sales",
  "construction",
  "subway",
  "crime",
  "hate",
  "streets",
] as const;
export type Topic = (typeof TOPICS)[number];

/** What a page asks for: how much each topic matters to it, and where it is. */
export interface Want {
  kind: PageKind;
  topics: Partial<Record<string, number>>;
  /** The page's neighborhood (NTA 2020 code, "BK1401"), when it has one. */
  nta?: string;
  /** The page's borough as the NTA codes begin ("MN", "BX", "BK", "QN", "SI"). */
  boro?: string;
  /** The page's own address, so equally good stories are shared out between pages but stay put on one. */
  key: string;
}

/** A borough's name as the NTA codes begin. */
export const BORO_CODE: Record<string, string> = {
  manhattan: "MN",
  bronx: "BX",
  brooklyn: "BK",
  queens: "QN",
  "staten island": "SI",
};
export const boroCode = (name: string | null | undefined): string | undefined =>
  name ? BORO_CODE[name.trim().toLowerCase()] : undefined;

/** Below this a story is not about anything the page shows: better none than an unrelated one. */
const ENOUGH = 1;
/** A story this many days old or newer gets a lift that fades to nothing at this age. */
const NEW_DAYS = 21;
const NEW_LIFT = 1.5;
/** A story about this page's own neighborhood, or its borough. */
const IN_NTA = 2;
const IN_BORO = 0.5;
/** Stories within this much of the best fit take turns. */
const TIE = 0.75;

const DAY = 86_400_000;

/** How well a story fits a page; 0 when it doesn't fit the page's kind. */
export function fit(st: StoryCard, want: Want, today: string): number {
  if (!st.on?.includes(want.kind)) return 0;
  let n = 0;
  for (const t of st.topics ?? []) n += want.topics[t] ?? 0;
  const areas = st.areas ?? [];
  if (want.nta && areas.includes(want.nta)) n += IN_NTA;
  else if (want.boro && areas.some((a) => a.slice(0, 2) === want.boro)) n += IN_BORO;
  if (n < ENOUGH) return 0;
  const age = (Date.parse(`${today}T12:00:00Z`) - Date.parse(`${st.date}T12:00:00Z`)) / DAY;
  if (age >= 0 && age < NEW_DAYS) n += NEW_LIFT * (1 - age / NEW_DAYS);
  return n;
}

/** A small stable number for a string (FNV-1a), to share equally good stories out between pages. */
function turn(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/**
 * The stories a page links to, best first. `today` is New York's date (YYYY-MM-DD); pass one more
 * than the page shows so it can drop a story the reader has just come from.
 */
export function relatedStories(want: Want, all: StoryCard[], today: string, n = 2): StoryCard[] {
  const scored = all
    .map((st) => ({ st, f: fit(st, want, today) }))
    .filter((x) => x.f > 0)
    .sort((a, b) => b.f - a.f || b.st.date.localeCompare(a.st.date));
  const top = scored[0]?.f ?? 0;
  const near = scored.filter((x) => x.f >= top - TIE);
  const rest = scored.slice(near.length);
  near.sort((a, b) => turn(want.key + a.st.path) - turn(want.key + b.st.path));
  return [...near, ...rest].slice(0, n).map((x) => x.st);
}

/** New York's date today, YYYY-MM-DD. */
export const nyToday = (now = new Date()): string => now.toLocaleDateString("en-CA", { timeZone: "America/New_York" });

/** A building headline's tag (dossier/headlines.ts) and the topics it raises, by how much. */
const TAG_TOPICS: Record<string, Partial<Record<Topic, number>>> = {
  "winter heat": { heat: 3 },
  "new owner": { sales: 2 },
  ownership: { sales: 1 },
  owner: { sales: 1 },
  "next door": { construction: 2 },
  "sidewalk shed": { construction: 1 },
  facade: { construction: 1 },
  pests: { pests: 2 },
  subway: { subway: 1.5 },
  trains: { subway: 1.5 },
  "late nights": { subway: 1.5 },
};

/**
 * What a building page asks of the stories: housing where people live, and whatever its own
 * headlines are about (a building with a winter of heat complaints wants the heat stories most).
 */
export function buildingWant(o: { bbl: string; tags: string[]; homes: number; nta?: string }): Want {
  const topics: Partial<Record<string, number>> = o.homes > 0 ? { housing: 1 } : {};
  for (const tag of new Set(o.tags))
    for (const [t, w] of Object.entries(TAG_TOPICS[tag] ?? {})) topics[t] = Math.max(topics[t] ?? 0, w);
  return { kind: "building", topics, nta: o.nta, boro: o.nta?.slice(0, 2), key: `/b/${o.bbl}` };
}

/** What a neighborhood, tract or ZIP page asks of the stories: the city's life in general. */
export function placeWant(o: { key: string; nta?: string; boro?: string }): Want {
  return {
    kind: "place",
    topics: { housing: 1, crime: 1, restaurants: 1, heat: 0.5, sales: 0.5, subway: 0.5 },
    nta: o.nta,
    boro: o.boro ?? o.nta?.slice(0, 2),
    key: o.key,
  };
}

/** The codes for live rats, mice and roaches, the pests the restaurant story counts. */
const PEST_CODES = new Set(["04K", "04L", "04M"]);

/**
 * What a page passes, in its own terms; wantOf turns it into a Want. Pages import only this type,
 * so the matching code loads with the stories, not in the page's first bundle.
 */
export type Ask =
  | { kind: "biz"; id: string; boro: string | null; codes: string[][] | null }
  | { kind: "building"; bbl: string; tags: string[]; homes: number; nta?: string }
  | { kind: "place"; key: string; nta?: string; boroName?: string };

/** A restaurant (codes: its inspections' violation codes) wants restaurants, and pests if it was cited for them. */
export function bizWant(o: { id: string; boro: string | null; codes: string[][] | null }): Want {
  const pests = !!o.codes?.some((c) => c.some((x) => PEST_CODES.has(x)));
  return {
    kind: "biz",
    topics: o.codes ? { restaurants: 2, ...(pests ? { pests: 2 } : {}) } : {},
    boro: boroCode(o.boro),
    key: `/biz/${o.id}`,
  };
}

export function wantOf(a: Ask): Want {
  if (a.kind === "biz") return bizWant(a);
  if (a.kind === "building") return buildingWant(a);
  return placeWant({ key: a.key, nta: a.nta, boro: boroCode(a.boroName) });
}
