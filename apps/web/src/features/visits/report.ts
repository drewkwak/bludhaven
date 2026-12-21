// The private visitors report (/ops/visits): what the page shows, built from rows of the app's own
// product events (C12, ADR 0017). A visit is one "from" event: every page load that did not come
// from this site sends one, the way Web Analytics counts visits. A page view is one "view" event.
// Bots never run the beacon, and internal visits are dropped before they are written. Days and
// hours are New York's. Free of the Worker, so it is tested in plain bun.
import type { Reading } from "./reads";
import { DIRECT } from "../analytics/from";

export const RANGES = ["today", "7d", "30d"] as const;
export type Range = (typeof RANGES)[number];
export const isRange = (x: unknown): x is Range => typeof x === "string" && (RANGES as readonly string[]).includes(x);

export interface Row {
  key: string;
  label: string;
  n: number;
  /** A page to open, when the row names one. */
  href?: string;
}

export interface Day {
  /** YYYY-MM-DD in New York. */
  day: string;
  visits: number;
  views: number;
}

export interface Visits {
  /** When it was read, ms. */
  at: number;
  range: Range;
  live: { visits: number; views: number; minutes: number[] };
  today: { visits: number; views: number; hours: number[]; yesterday: number[]; yesterdaySoFar: number };
  /** The last 30 days, oldest first, today last. */
  days: Day[];
  pages: Row[];
  stories: Row[];
  /** Business pages, each by name (views carry the business's id since Dec 2026). */
  businesses: Row[];
  sources: Row[];
  device: { phone: number; desktop: number };
  /** Visits by the site language they started in; "Not recorded" for visits before it was kept. */
  langs?: Row[];
  /** The language offer by the language it offered: times shown, switched and closed. */
  offers?: Offer[];
  /** The first day visits were counted (the first "direct" visit), when that is within the 30 days. */
  since?: string;
  /** Cloudflare Web Analytics' own count for the same range, when the token can read it. */
  cloudflare?: { visits: number; views: number };
  /** The latest visits of the last day, newest first. */
  recent: Recent[];
  /** How each story was read in the range (absent before the read event, or if its query failed). */
  reading?: Reading[];
}

/** One visit: when it started, where from, on what, and its pages in order (kinds, never places). */
export interface Recent {
  id: string;
  /** First and last event, ms. */
  at: number;
  last: number;
  /** The source's name, or undefined when the visit's start wasn't seen. */
  source?: string;
  device: "phone" | "desktop";
  /** The site languages the visit's pages were in, in the order first seen; empty before it was kept. */
  langs: string[];
  pages: { label: string; href?: string; n: number }[];
}

/** Raw rows as the queries return them (Analytics Engine, UTC). */
export interface HourRow {
  t: string;
  k: string;
  d: string;
  n: number;
}
export interface DetailRow {
  x: string;
  d: string;
  n: number;
}
export interface MinuteRow {
  t: string;
  k: string;
  n: number;
}
/** One event of a visit: v the visit id, i its place in its beacon. */
export interface VisitRow {
  v: string;
  t: string;
  k: string;
  x: string;
  d: string;
  i: number;
  /** The site language (EVENT_LANGS), or "" on rows written before it was kept. */
  l?: string;
}

export const TZ = "America/New_York";
const HOUR = 3_600_000;
const parts = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
});

/** New York's day and hour for a moment. */
export function nyOf(ms: number): { day: string; hour: number } {
  const p = Object.fromEntries(parts.formatToParts(ms).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

/** The moment a New York day starts, ms. */
export function nyMidnight(day: string): number {
  const [y = 0, m = 1, d = 1] = day.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d, 5);
  return guess - nyOf(guess).hour * HOUR;
}

/** The New York day `n` days before `day`. */
export function dayBefore(day: string, n = 1): string {
  return nyOf(nyMidnight(day) - n * 24 * HOUR + 12 * HOUR).day;
}

/** When a range starts, ms: today's midnight, or 6 or 29 days before it. */
export function rangeStart(range: Range, now: number): number {
  const today = nyOf(now).day;
  const back = { today: 0, "7d": 6, "30d": 29 }[range];
  return nyMidnight(dayBefore(today, back));
}

/** Analytics Engine's "2026-12-06 14:00:00" (UTC) as ms. */
export const utcMs = (t: string) => Date.parse(`${t.replace(" ", "T")}Z`);

const PAGES: Record<string, { label: string; href?: string }> = {
  "/": { label: "Map and search", href: "/" },
  "/b/:id": { label: "Building pages" },
  "/n/:id": { label: "Neighborhood pages" },
  "/t/:id": { label: "Census tract pages" },
  "/z/:id": { label: "ZIP code pages" },
  "/o/:id": { label: "Owner pages" },
  "/biz": { label: "Business pages" },
  "/benefits": { label: "Benefits", href: "/benefits" },
  "/stories": { label: "Stories list", href: "/stories" },
  "/s/:id": { label: "Stories" },
  "/places": { label: "Places", href: "/places" },
  "/compare": { label: "Compare" },
  "/park": { label: "Parking", href: "/park" },
  "/restaurant-grades": { label: "Restaurant grades", href: "/restaurant-grades" },
  "/tenant-help": { label: "Tenant help", href: "/tenant-help" },
  "/catalog": { label: "Data catalog", href: "/catalog" },
  "/donate": { label: "Donate", href: "/donate" },
  "/suggest": { label: "Suggest a change", href: "/suggest" },
  "/privacy": { label: "Privacy", href: "/privacy" },
  "/accessibility": { label: "Accessibility", href: "/accessibility" },
  other: { label: "Other pages" },
};

/** Biggest first; ties by label so the order holds still between refreshes. */
const byCount = (a: Row, b: Row) => b.n - a.n || a.label.localeCompare(b.label);

function tally(into: Map<string, Row>, key: string, make: () => Omit<Row, "n">, n: number) {
  const row = into.get(key) ?? { ...make(), n: 0 };
  row.n += n;
  into.set(key, row);
}

const isStoryView = (x: string) => /^\/s\/[a-z0-9-]+$/.test(x);
const isBizView = (x: string) => /^\/biz\/[A-Za-z0-9-]+$/.test(x);
const bizOf = (x: string, titles: Record<string, string>): Omit<Row, "n"> => ({ key: x, label: titles[x] ?? `Business ${x.slice(5)}`, href: x });
/** A view's row: a story or a business by name, else its kind of page. */
const pageOf = (x: string, titles: Record<string, string>) => {
  if (isStoryView(x)) return storyOf(x, titles);
  return isBizView(x) ? bizOf(x, titles) : kindOf(x);
};
const kindOf = (key: string): Omit<Row, "n"> => ({ key, label: PAGES[key]?.label ?? key, ...(PAGES[key]?.href ? { href: PAGES[key].href } : {}) });
const storyOf = (x: string, titles: Record<string, string>): Omit<Row, "n"> => ({ key: x, label: titles[x] ?? x.slice(3), href: x });

/** Pages by kind, and each story by name. A story's view is "/s/<slug>"; the app's are route shapes. */
export function pagesOf(rows: DetailRow[], titles: Record<string, string>): Pick<Visits, "pages" | "stories" | "businesses"> {
  const pages = new Map<string, Row>();
  const stories = new Map<string, Row>();
  const businesses = new Map<string, Row>();
  for (const r of rows) {
    const story = isStoryView(r.x);
    const biz = isBizView(r.x);
    let key = r.x;
    if (story) key = "/s/:id";
    if (biz) key = "/biz";
    tally(pages, key, () => kindOf(key), r.n);
    if (story) tally(stories, r.x, () => storyOf(r.x, titles), r.n);
    if (biz) tally(businesses, r.x, () => bizOf(r.x, titles), r.n);
  }
  const sorted = (m: Map<string, Row>) => [...m.values()].sort(byCount);
  return { pages: sorted(pages), stories: sorted(stories), businesses: sorted(businesses) };
}

/** Sites that stand for one source, checked in order: the first match names the row. */
const SOURCES: [RegExp, string][] = [
  [/^direct$/, "Direct"],
  [/^(ig|instagram\.com|com\.instagram\.android)$/, "Instagram"],
  [/^(t\.co|x\.com|twitter\.com|mobile\.twitter\.com|com\.twitter\.android)$/, "X"],
  [/(^|\.)reddit\.com$|^com\.reddit\.frontpage$/, "Reddit"],
  [
    /^(chatgpt\.com|chat\.openai\.com|perplexity\.ai|claude\.ai|gemini\.google\.com|copilot\.microsoft\.com)$/,
    "AI assistants",
  ],
  [/(^|\.)google\.[a-z.]+$|^com\.google\.android\./, "Google"],
  [
    /^(bing\.com|duckduckgo\.com|search\.yahoo\.com|yahoo\.com|ecosia\.org|search\.brave\.com|kagi\.com)$/,
    "Other search",
  ],
  [/^(facebook\.com|m\.facebook\.com|com\.facebook\.katana)$/, "Facebook"],
  [/^(bsky\.app|go\.bsky\.app)$/, "Bluesky"],
  [/^(threads\.net|threads\.com)$/, "Threads"],
  [/^(linkedin\.com|lnkd\.in)$/, "LinkedIn"],
  [/^news\.ycombinator\.com$/, "Hacker News"],
];

/** The source a "from" detail belongs to: a named group, or the site itself. */
export function sourceKey(x: string): string {
  const host = x === DIRECT || x === "ig" ? x : x.replace(/^site:/, "");
  return SOURCES.find(([re]) => re.test(host))?.[1] ?? host;
}

/** Each site language's name on the visitors page. */
export const LANG_NAMES: Record<string, string> = {
  en: "English",
  es: "Spanish",
  "zh-hans": "Chinese (Simplified)",
  "zh-hant": "Chinese (Traditional)",
};

export interface Offer {
  key: string;
  label: string;
  shown: number;
  yes: number;
  no: number;
}

/** The language offer's rows ("shown:es", "yes:zh-hans"...) as one line per language, most shown first. */
export function offersOf(rows: DetailRow[]): Offer[] {
  const out = new Map<string, Offer>();
  for (const r of rows) {
    const [what = "", key = ""] = /^(shown|yes|no):(es|zh-hans|zh-hant)$/.exec(r.x)?.slice(1) ?? [];
    if (!key) continue;
    const o = out.get(key) ?? { key, label: LANG_NAMES[key] ?? key, shown: 0, yes: 0, no: 0 };
    if (what === "shown") o.shown += r.n;
    else if (what === "yes") o.yes += r.n;
    else o.no += r.n;
    out.set(key, o);
  }
  return [...out.values()].sort((a, b) => b.shown - a.shown || a.key.localeCompare(b.key));
}

/** Visits by the language they started in, biggest first; rows from before it was kept last. */
export function langsOf(rows: DetailRow[]): Row[] {
  const out = new Map<string, Row>();
  for (const r of rows) {
    const key = LANG_NAMES[r.x] ? r.x : "";
    tally(out, key, () => ({ key, label: LANG_NAMES[key] ?? "Not recorded" }), r.n);
  }
  const known = [...out.values()].filter((r) => r.key).sort(byCount);
  const before = out.get("");
  return before ? [...known, before] : known;
}

/** Visits by source, and by phone or desktop. */
export function sourcesOf(rows: DetailRow[]): { sources: Row[]; device: Visits["device"] } {
  const out = new Map<string, Row>();
  const device = { phone: 0, desktop: 0 };
  for (const r of rows) {
    const key = sourceKey(r.x);
    tally(out, key, () => ({ key, label: key }), r.n);
    if (r.d === "phone") device.phone += r.n;
    else device.desktop += r.n;
  }
  return { sources: [...out.values()].sort(byCount), device };
}

/** Phone and desktop page views, for a range with no visits counted yet. */
export function viewDevices(rows: HourRow[], start: number): Visits["device"] {
  const device = { phone: 0, desktop: 0 };
  for (const r of rows) {
    if (r.k !== "view" || utcMs(r.t) < start) continue;
    if (r.d === "phone") device.phone += r.n;
    else device.desktop += r.n;
  }
  return device;
}

/** Visits and views per New York day (the last 30) and per hour of today and yesterday. */
export function seriesOf(rows: HourRow[], now: number): { days: Day[]; today: Visits["today"] } {
  const today = nyOf(now).day;
  const yesterday = dayBefore(today);
  const days: Day[] = Array.from({ length: 30 }, (_, i) => ({ day: dayBefore(today, 29 - i), visits: 0, views: 0 }));
  const index = new Map(days.map((d, i) => [d.day, i]));
  const hours = Array.from({ length: nyOf(now).hour + 1 }, () => 0);
  const yHours = Array.from({ length: 24 }, () => 0);
  let yesterdaySoFar = 0;
  for (const r of rows) {
    const ms = utcMs(r.t);
    const at = nyOf(ms);
    const d = days[index.get(at.day) ?? -1];
    if (!d) continue;
    if (r.k === "view") d.views += r.n;
    if (r.k !== "from") continue;
    d.visits += r.n;
    if (at.day === today) hours[at.hour] = (hours[at.hour] ?? 0) + r.n;
    if (at.day !== yesterday) continue;
    yHours[at.hour] = (yHours[at.hour] ?? 0) + r.n;
    if (ms + 24 * HOUR <= now) yesterdaySoFar += r.n;
  }
  const last = days[days.length - 1] ?? { visits: 0, views: 0 };
  return { days, today: { visits: last.visits, views: last.views, hours, yesterday: yHours, yesterdaySoFar } };
}

/** The last 30 minutes: visits, views, and views per minute, oldest first. */
export function liveOf(rows: MinuteRow[], now: number): Visits["live"] {
  const start = Math.floor(now / 60_000) * 60_000 - 29 * 60_000;
  const minutes = Array.from({ length: 30 }, () => 0);
  let visits = 0;
  let views = 0;
  for (const r of rows) {
    const i = Math.floor((utcMs(r.t) - start) / 60_000);
    if (i < 0 || i > 29) continue;
    if (r.k === "from") visits += r.n;
    if (r.k !== "view") continue;
    views += r.n;
    minutes[i] = (minutes[i] ?? 0) + r.n;
  }
  return { visits, views, minutes };
}

/** Change from the same time yesterday, as a whole percent; undefined with nothing to compare. */
export function changeOf(now: number, before: number): number | undefined {
  if (before < 5) return undefined;
  return Math.round(((now - before) / before) * 100);
}

/** A count for a person: 1,234 or 12.3k. */
export function countText(n: number): string {
  if (n < 10_000) return n.toLocaleString("en-US");
  return `${(n / 1000).toFixed(n < 100_000 ? 1 : 0)}k`;
}

/** A visit's events in the order they happened: by arrival, then place in the beacon. */
const inOrder = (a: VisitRow, b: VisitRow) => utcMs(a.t) - utcMs(b.t) || a.i - b.i;

function visitOf(id: string, rows: VisitRow[], titles: Record<string, string>): Recent {
  const sorted = [...rows].sort(inOrder);
  const from = sorted.find((r) => r.k === "from");
  const pages: Recent["pages"] = [];
  for (const r of sorted) {
    if (r.k !== "view") continue;
    const page = pageOf(r.x, titles);
    const prev = pages[pages.length - 1];
    // The same kind of page twice in a row (one building, then another) reads as one step, ×2.
    if (prev?.label === page.label) prev.n += 1;
    else pages.push({ label: page.label, ...(page.href ? { href: page.href } : {}), n: 1 });
  }
  return {
    id,
    at: utcMs(sorted[0]?.t ?? ""),
    last: utcMs(sorted[sorted.length - 1]?.t ?? ""),
    ...(from ? { source: sourceKey(from.x) } : {}),
    device: sorted.some((r) => r.d === "phone") ? "phone" : "desktop",
    langs: [...new Set(sorted.map((r) => r.l ?? "").filter((l) => LANG_NAMES[l]))],
    pages,
  };
}

/** The business ids the views name, for looking up their names. */
export function bizIds(xs: string[]): string[] {
  return [...new Set(xs.filter(isBizView).map((x) => x.slice(5)))];
}

/** The latest visits, newest first, each with its pages in order. */
export function recentOf(rows: VisitRow[], titles: Record<string, string>, limit = 30): Recent[] {
  const by = new Map<string, VisitRow[]>();
  for (const r of rows) {
    if (!/^[a-f0-9]{16}$/.test(r.v)) continue;
    const list = by.get(r.v) ?? [];
    list.push(r);
    by.set(r.v, list);
  }
  return [...by.entries()]
    .map(([id, rs]) => visitOf(id, rs, titles))
    .sort((a, b) => b.last - a.last)
    .slice(0, limit);
}
