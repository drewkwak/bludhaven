// The part of the home report the browser runs (G15 keeps headlines.ts on the server): the sunlight
// headline, which needs the 3D worker's numbers, and the pick of which headlines to show.
import type { Headline } from "./headlines";
import { sunVerdict } from "./stage/hologram/days";

const half = (h: number) => {
  const r = Math.round(h * 2) / 2;
  return r % 1 ? `${Math.floor(r) || ""}½` : String(r);
};

/**
 * Direct sun on the shortest day: news when it's sunny anyway, or when little gets in. The title is the
 * Sunlight box's own verdict (sunVerdict), so the report and the box never call it two ways (QA-140).
 */
export function sunHeadline(bbl: string, sun: { top: number; ground: number; up: number }): Headline | null {
  const { top, ground, up } = sun;
  if (!(up > 0)) return null;
  const href = `/b/${bbl}#sunlight`;
  const title = sunVerdict(top, ground, up);
  const hours = `About ${half(top)} hours of direct sun on the top floor on December 21${ground < top - 0.5 ? `, ${half(ground)} on the ground floor` : ""}, of ${half(up)} hours of daylight.`;
  if (title === "Sunny, even in winter.") return { key: "sun", tone: "better", tag: "sun", title, body: hours, href, go: "See the sun hour by hour", score: 46 };
  if (title === "Little direct sun in winter." || title === "Almost no direct sun in winter.")
    return {
      key: "sun",
      tone: "worse",
      tag: "sun",
      title,
      body: `${hours} The buildings around it block the sun for most of the day.`,
      href,
      go: "See the sun hour by hour",
      score: 66,
    };
  return null;
}

/**
 * Best first: at most `n`, no more than `maxWorse` of them bad news, and one piece of good news kept
 * when there is any, so a page never reads as a list of alarms alone.
 */
export function pickHeadlines(all: Headline[], n = 6, maxWorse = 4): Headline[] {
  const sorted = [...all].sort((a, b) => b.score - a.score);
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
