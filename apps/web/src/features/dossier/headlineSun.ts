// The part of the home report the browser runs (G15 keeps headlines.ts on the server): the sunlight
// headline, which needs the 3D worker's numbers, and the pick of which headlines to show.
import type { Headline } from "./headlines";
import { acrossWords, daylightHours, sunLevel } from "./stage/hologram/days";
import { m } from "../../paraglide/messages.js";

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
  const at = across ? ` ${m.bld_hl_sun_measured({ across })}` : "";
  if (level === "sunny" || level === "upper")
    return {
      key: "sun",
      tone: "better",
      tag: "sun",
      // When the street level is much darker, say it's the upper floors, so the Sunlight box below agrees (QA-140).
      title: level === "sunny" ? m.bld_hl_sun_sunny() : m.bld_hl_sun_upper(),
      body: `${(ground < top - 0.5 ? m.bld_hl_sun_good_ground : m.bld_hl_sun_good)({ top: half(top), ground: half(ground), up: daylightHours(up) })}${at}`,
      href,
      go: m.bld_hl_go_sun(),
      score: 46,
    };
  if (level === "none" || level === "little")
    return {
      key: "sun",
      tone: "worse",
      tag: "sun",
      title: level === "none" ? m.bld_hl_sun_none() : top < 1 ? m.bld_hl_sun_under_hour() : m.bld_hl_sun_under_two(),
      body: `${m.bld_hl_sun_blocked({ up: half(up) })}${at}`,
      href,
      go: m.bld_hl_go_sun(),
      score: 66,
    };
  // Neither: still worth one plain line, low in the ranking, so most homes say something about sun.
  return {
    key: "sun",
    tone: "typical",
    tag: "sun",
    title: (ground < top - 0.5 ? m.bld_hl_sun_typical_ground : m.bld_hl_sun_typical)({ top: half(top), ground: half(ground) }),
    body: `${m.bld_hl_sun_typical_body({ up: daylightHours(up) })}${at}`,
    href,
    go: m.bld_hl_go_sun(),
    score: 30,
  };
}


/**
 * Best first: at most `n`, no more than `maxWorse` of them bad news, and one piece of good news kept
 * when there is any, so a page never reads as a list of alarms alone.
 */
export function pickHeadlines(sorted: Headline[], n = 6, maxWorse = 4): Headline[] {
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
