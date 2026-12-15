// Made-up numbers for drawing /ops/visits in local development (?sample=1), run through the same
// code as the real rows. Never shipped: only a development-only import reaches it.
import {
  langsOf,
  offersOf,
  liveOf,
  recentOf,
  pagesOf,
  rangeStart,
  seriesOf,
  sourcesOf,
  type DetailRow,
  type HourRow,
  type MinuteRow,
  type Range,
  type VisitRow,
  type Visits,
} from "./report";
import { readsOf } from "./reads";

/** A repeatable noise source, so a refresh draws the same picture. */
function rand(seed: number) {
  let x = seed;
  return () => {
    x = (x * 1_103_515_245 + 12_345) % 2_147_483_648;
    return x / 2_147_483_648;
  };
}

const t = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace("T", " ");
/** Visits in an hour of New York's day: quiet overnight, busy at lunch and in the evening. */
const CURVE = [2, 1, 1, 0, 0, 1, 2, 4, 7, 9, 10, 11, 13, 12, 11, 11, 12, 14, 16, 18, 17, 14, 9, 5];

function hourRows(now: number, r: () => number): HourRow[] {
  const out: HourRow[] = [];
  const top = Math.floor(now / 3_600_000) * 3_600_000;
  for (let h = 0; h < 31 * 24; h++) {
    const at = top - h * 3_600_000;
    const nyHour = (new Date(at).getUTCHours() + 19) % 24;
    const grow = 1 + (31 * 24 - h) / (31 * 24);
    const spike = h > 50 && h < 70 ? 3 : 1;
    const visits = Math.round((CURVE[nyHour] ?? 0) * grow * spike * (0.6 + r() * 0.8));
    for (const d of ["phone", "desktop"]) {
      const share = d === "phone" ? 0.68 : 0.32;
      out.push({ t: t(at), k: "from", d, n: Math.round(visits * share) });
      out.push({ t: t(at), k: "view", d, n: Math.round(visits * share * (2.2 + r())) });
    }
  }
  return out;
}

const PAGE_MIX: [string, number][] = [
  ["/", 0.31],
  ["/b/:id", 0.22],
  ["/s/a-grade-restaurants", 0.14],
  ["/n/:id", 0.08],
  ["/s/assaults-on-asian-new-yorkers", 0.06],
  ["/benefits", 0.05],
  ["/biz/50001001", 0.02],
  ["/biz/50001002", 0.012],
  ["/biz/50001003", 0.008],
  ["/z/:id", 0.03],
  ["/s/building-sales-and-construction", 0.025],
  ["/t/:id", 0.02],
  ["/stories", 0.015],
  ["/restaurant-grades", 0.01],
  ["other", 0.01],
];
const SOURCE_MIX: [string, number][] = [
  ["direct", 0.38],
  ["site:t.co", 0.21],
  ["site:reddit.com", 0.14],
  ["site:google.com", 0.11],
  ["ig", 0.06],
  ["site:com.reddit.frontpage", 0.03],
  ["site:bing.com", 0.02],
  ["site:chatgpt.com", 0.015],
  ["site:streeteasy.com", 0.01],
];

const PATHS: string[][] = [
  ["/", "/b/:id", "/b/:id", "/n/:id"],
  ["/s/a-grade-restaurants", "/restaurant-grades", "/biz/50001001", "/biz/50001002", "/biz/50001003"],
  ["/"],
  ["/s/assaults-on-asian-new-yorkers", "/stories", "/s/building-sales-and-construction"],
  ["/benefits", "/benefits"],
  ["/", "/z/:id", "/t/:id", "/b/:id", "/o/:id", "/b/:id"],
];
const LANGS = ["en", "en", "es", "en", "zh-hans", "en", "en", "es", "zh-hant", "en", "", ""];
const FROM = ["site:t.co", "direct", "site:reddit.com", "site:google.com", "ig", "site:com.reddit.frontpage"];

function visitRows(now: number, r: () => number): VisitRow[] {
  const out: VisitRow[] = [];
  for (let n = 0; n < 24; n++) {
    const v = (0x1000_0000_0000 + n * 7919).toString(16).padStart(16, "a");
    const start = now - n * 11 * 60_000 - Math.round(r() * 300_000);
    const d = r() < 0.7 ? "phone" : "desktop";
    const l = LANGS[n % LANGS.length] ?? "";
    out.push({ v, t: t(start), k: "from", x: FROM[n % FROM.length] ?? "direct", d, i: 1, l });
    (PATHS[n % PATHS.length] ?? []).forEach((x, i) => out.push({ v, t: t(start + i * 40_000), k: "view", x, d, i: 0, l }));
  }
  return out;
}

export function sampleVisits(range: Range, now: number): Visits {
  const r = rand(7);
  const hours = hourRows(now, r);
  const start = rangeStart(range, now);
  const visits = hours
    .filter((h) => h.k === "from" && Date.parse(`${h.t.replace(" ", "T")}Z`) >= start)
    .reduce((a, h) => a + h.n, 0);
  const pages: DetailRow[] = PAGE_MIX.map(([x, s]) => ({ x, d: "", n: Math.round(visits * 2.6 * s) }));
  const sources: DetailRow[] = SOURCE_MIX.flatMap(([x, s]) => [
    { x, d: "phone", n: Math.round(visits * s * 0.7) },
    { x, d: "desktop", n: Math.round(visits * s * 0.3) },
  ]);
  const minutes: MinuteRow[] = Array.from({ length: 30 }, (_, i) => ({
    t: t(Math.floor(now / 60_000) * 60_000 - i * 60_000),
    k: "view",
    n: Math.round(r() * r() * 5),
  }));
  minutes.push({ t: t(now - 4 * 60_000), k: "from", n: 7 });
  const titles = {
    "/s/a-grade-restaurants": "A third of New York's A-grade restaurants were cited for mice, rats or roaches",
    "/s/assaults-on-asian-new-yorkers": "Serious assaults on Asian New Yorkers have doubled",
    "/s/building-sales-and-construction": "Where buildings sell, cranes follow",
    "/biz/50001001": "Sample Noodle House",
    "/biz/50001002": "Sample Corner Deli",
    "/biz/50001003": "No such business (50001003)",
  };
  const src = sourcesOf(sources);
  return {
    at: now,
    range,
    live: liveOf(minutes, now),
    ...seriesOf(hours, now),
    ...pagesOf(pages, titles),
    sources: src.sources,
    device: src.device,
    langs: langsOf([
      { x: "en", d: "", n: Math.round(visits * 0.71) },
      { x: "es", d: "", n: Math.round(visits * 0.12) },
      { x: "zh-hans", d: "", n: Math.round(visits * 0.05) },
      { x: "zh-hant", d: "", n: Math.round(visits * 0.02) },
      { x: "", d: "", n: Math.round(visits * 0.1) },
    ]),
    offers: offersOf([
      { x: "shown:zh-hans", d: "", n: Math.round(visits * 0.06) },
      { x: "yes:zh-hans", d: "", n: Math.round(visits * 0.02) },
      { x: "no:zh-hans", d: "", n: Math.round(visits * 0.01) },
      { x: "shown:es", d: "", n: Math.round(visits * 0.09) },
      { x: "yes:es", d: "", n: Math.round(visits * 0.03) },
      { x: "no:es", d: "", n: Math.round(visits * 0.04) },
      { x: "shown:zh-hant", d: "", n: Math.round(visits * 0.01) },
    ]),
    cloudflare: { visits: Math.round(visits * 0.86), views: Math.round(visits * 2.1) },
    recent: recentOf(visitRows(now, r), titles),
    reading: readsOf(readRows(r, Object.keys(titles)), titles),
  };
}

/** Made-up reads: most leave within a minute, some read to the end. */
function readRows(r: () => number, paths: string[]): DetailRow[] {
  return paths.flatMap((p, k) =>
    Array.from({ length: 40 - k * 12 }, () => {
      const secs = Math.round(r() * r() * 240);
      return { x: `${p}:${secs}:${Math.min(100, Math.floor(secs / 16) * 10 + 10)}`, d: "", n: 1 };
    }),
  );
}
