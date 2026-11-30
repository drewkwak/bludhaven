// The part of the home report the browser runs (G15 keeps headlines.ts on the server): the sunlight
// headline, which needs the 3D worker's numbers, and the pick of which headlines to show.
import type { Headline } from "./headlines";
import { acrossWords, sunLevel } from "./stage/hologram/days";

const half = (h: number) => {
  const r = Math.round(h * 2) / 2;
  return r % 1 ? `${Math.floor(r) || ""}½` : String(r);
};

/** Direct sun on the shortest day: news when it's sunny anyway, or when almost none gets in. */
export function sunHeadline(_bbl: string, sun: { top: number; ground: number; up: number; buildings?: number }): Headline | null {
  const { top, ground, up } = sun;
  if (!(up > 0)) return null;
  // An in-page anchor: a full /b/ link drops ?a= and renames the page (QA-143).
  const href = "#sunlight";
  const level = sunLevel(top, ground, up);
  const across = acrossWords(sun.buildings ?? 1);
  const at = across ? ` Measured at ${across}.` : "";
  if (level === "sunny" || level === "upper")
    return {
      key: "sun",
      tone: "better",
      tag: "sun",
      // When the street level is much darker, say it's the upper floors, so the Sunlight box below agrees (QA-140).
      title: level === "sunny" ? "Sunny even on the shortest day of the year." : "The upper floors get sun even on the shortest day of the year.",
      body: `About ${half(top)} hours of direct sun on the top floor on December 21${ground < top - 0.5 ? `, ${half(ground)} on the ground floor` : ""}, of ${half(up)} hours of daylight.${at}`,
      href,
      go: "See the sun hour by hour",
      score: 46,
    };
  if (level === "none" || level === "little")
    return {
      key: "sun",
      tone: "worse",
      tag: "sun",
      title:
        level === "none"
          ? "Almost no direct sun reaches this building in winter."
          : `Under ${top < 1 ? "an hour" : "2 hours"} of direct sun in winter, even on the top floor.`,
      body: `On December 21 the buildings around it block the sun for most of the ${half(up)} hours it's up.${at}`,
      href,
      go: "See the sun hour by hour",
      score: 66,
    };
  // Neither: still worth one plain line, low in the ranking, so most homes say something about sun.
  return {
    key: "sun",
    tone: "typical",
    tag: "sun",
    title: `About ${half(top)} hours of direct sun in winter on the top floor${ground < top - 0.5 ? `, ${half(ground)} on the ground floor` : ""}.`,
    body: `On December 21, the shortest day, of ${half(up)} hours of daylight. Lower floors facing a street or a tall neighbor get less.${at}`,
    href,
    go: "See the sun hour by hour",
    score: 30,
  };
}

/** A second headline on a topic already shown counts this much less: the first few lines cover different things. */
const REPEAT_TOPIC = 20;
const URGENT = 90;
/** Best first, a topic's second line ranked below the next topic's first (two "rent" lines at the top read as one). */
export function diverse(sorted: Headline[]): Headline[] {
  const seen: Record<string, number> = {};
  // Something to act on now (a vacate order beside open hazards) keeps its place whatever its topic.
  const at = (h: Headline) => {
    const k = (seen[h.tag] = (seen[h.tag] ?? -1) + 1);
    return h.score >= URGENT ? h.score : h.score - REPEAT_TOPIC * k;
  };
  return sorted.map((h) => [h, at(h)] as const).sort((a, b) => b[1] - a[1]).map(([h]) => h);
}

/**
 * Best first: at most `n`, no more than `maxWorse` of them bad news, and one piece of good news kept
 * when there is any, so a page never reads as a list of alarms alone.
 */
export function pickHeadlines(all: Headline[], n = 6, maxWorse = 4): Headline[] {
  const sorted = diverse([...all].sort((a, b) => b.score - a.score));
  const out: Headline[] = [];
  let worse = 0;
  for (const h of sorted) {
    if (out.length >= n) break;
    if (h.tone === "worse") {
      if (worse >= maxWorse) continue;
      worse++;
    }
    out.push(h);
  }
  const good = sorted.find((h) => h.tone === "better");
  if (good && !out.includes(good)) {
    if (out.length >= n) out.pop();
    out.push(good);
  }
  return out;
}

/**
 * The sun line arrives seconds after the page (QA-190), so it never reorders the list someone is
 * reading: it goes last. A plain one only fills a free row; good or bad news is added even then.
 */
export function withSun(items: Headline[], sun: Headline | null, n = 6): Headline[] {
  if (!sun) return items;
  if (sun.tone === "typical" && items.length >= n) return items;
  return [...items, sun];
}
