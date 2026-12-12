// Browser-side sunlight headline and headline selection (keeps headlines.ts server-only for G15).
import type { Headline } from "./headlines";
import { acrossWords, daylightHours, sunLevel } from "./stage/hologram/days";
import { m } from "../../paraglide/messages.js";

const half = (h: number) => {
  const r = Math.round(h * 2) / 2;
  return r % 1 ? `${Math.floor(r) || ""}½` : String(r);
};

export function sunHeadline(_bbl: string, sun: { top: number; ground: number; up: number; buildings?: number }): Headline | null {
  const { top, ground, up } = sun;
  if (!(up > 0)) return null;
  const level = sunLevel(top, ground, up);
  const across = acrossWords(sun.buildings ?? 1);
  const at = across ? ` ${m.bld_hl_sun_measured({ across })}` : "";
  const base = { key: "sun", tag: "sun", href: "#sunlight", go: m.bld_hl_go_sun() };
  if (level === "sunny" || level === "upper")
    return {
      ...base, tone: "better", score: 46,
      title: level === "sunny" ? m.bld_hl_sun_sunny() : m.bld_hl_sun_upper(),
      body: `${(ground < top - 0.5 ? m.bld_hl_sun_good_ground : m.bld_hl_sun_good)({ top: half(top), ground: half(ground), up: daylightHours(up) })}${at}`,
    };
  if (level === "none" || level === "little")
    return {
      ...base, tone: "worse", score: 66,
      title: level === "none" ? m.bld_hl_sun_none() : top < 1 ? m.bld_hl_sun_under_hour() : m.bld_hl_sun_under_two(),
      body: `${m.bld_hl_sun_blocked({ up: half(up) })}${at}`,
    };
  return {
    ...base, tone: "typical", score: 30,
    title: (ground < top - 0.5 ? m.bld_hl_sun_typical_ground : m.bld_hl_sun_typical)({ top: half(top), ground: half(ground) }),
    body: `${m.bld_hl_sun_typical_body({ up: daylightHours(up) })}${at}`,
  };
}

export function pickHeadlines(sorted: Headline[], n = 6, maxWorse = 4): Headline[] {
  const out: Headline[] = [];
  let worse = 0;
  for (const h of sorted) {
    if (out.length >= n) break;
    if (h.tone === "worse" && ++worse > maxWorse) continue;
    out.push(h);
  }
  const good = sorted.find((h) => h.tone === "better");
  if (good && !out.includes(good)) {
    if (out.length >= n) out.pop();
    out.push(good);
  }
  return out;
}

export function withSun(items: Headline[], sun: Headline | null, n = 6): Headline[] {
  if (!sun || (sun.tone === "typical" && items.length >= n)) return items;
  return [...items, sun];
}
