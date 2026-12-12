// Reader verification gate over word-derived search decisions (lib/plan): catches unread words,
// unheld data gaps, typos, subway station grain mismatches, and building-section shortcuts.
import type { Decision } from "./route";
import { readPart, type Plan } from "../../lib/plan/read";
import { addressesIn } from "../../lib/addresses";
import { laneAsked, laneOf } from "../../lib/lotLane";
import { homeViewAt, lotSection } from "../../lib/lotSection";
import { subwayMapHref } from "../../lib/tripAsk";
import { restaurantAsk } from "../../lib/restaurantAsk";
import { gapWhat, offered, tryNote } from "../../lib/lang/notes";
import { m } from "../../paraglide/messages.js";
import { LAYER_INFO } from "@bludhaven/catalog";

const SHOWS = new Set(["not-parsed", "map", "steps", "stack", "compare", "license-kind", "license-kind-places", "kind-places", "named-place"]);
const READ_FROM_WORDS = new Set([...SHOWS, "nonsense", "asks-first", "about-address"]);
const FIXES = new Set(["not-parsed", "nonsense", "map", "kind-places", "license-kind", "license-kind-places"]);
const BUILDING_ASKS = new Set(["count", "list", "about"]);
const RODENTS = /\b(rats?|mice|mouse|rodents?)\b/i;
const FOOD_STOP = /^(restaurants?|health|food|safety|grades?|graded|letter|inspections?|inspectors?|codes?|ratings?|scores?|violations?|department)$/;
const STATIONS_RANKED =
  /\b(which|what|top|most|least|fewest|worst|safest|dangerous|highest|lowest|ranked?|ranking)\b.*\b(subway|train|metro) (stations?|stops?|lines?)\b|\b(subway|train|metro) (stations?|stops?|lines?)\b.*\b(most|least|fewest|worst|safest|dangerous|highest|lowest)\b|\b(which|what) (stations?|stops?)\b|\b(estaci(ó|o)n(es)?|l[ií]neas?) de metro\b.*\b(m[aá]s|menos)\b|\bqu[eé] estaci(ó|o)n\b/i;

export const checks = (d: Decision) => READ_FROM_WORDS.has(d.rule);
const measureWords = (id: string | undefined, cat?: string) => {
  const name = id ? (LAYER_INFO[id]?.name ?? id) : m.search_note_this_measure();
  return cat ? `${name} (${cat.replace(/-/g, " ")})` : name;
};

export type Rerun = (text: string) => Promise<Decision>;
export type Read = (text: string) => Promise<Plan | undefined>;

export async function gate(text: string, d: Decision, plan: Plan, rerun: Rerun, read?: Read): Promise<Decision> {
  if (!READ_FROM_WORDS.has(d.rule)) return d;
  if (d.rule === "about-address") {
    const at = addressesIn(text);
    const i = at.length === 1 ? text.toLowerCase().indexOf(at[0]!.toLowerCase()) : -1;
    const head = i > 0 ? await read?.(text.slice(0, i)) : undefined;
    if ((laneOf(text) || RODENTS.test(text)) && laneAsked(text)) return d;
    if (head?.subjects.length && head.subjects.every((s) => s.type === "measure") && head.asks.every((a) => BUILDING_ASKS.has(a)) && !head.unread.length && !head.places.length) {
      if (homeViewAt(text) !== null) return d;
      const there = await rerun(at[0]!);
      if (there.rule === "address" && there.do === "hit") return { ...there, hit: { ...there.hit, at: lotSection(text) } };
      if (there.rule === "address") return there;
    }
    return d;
  }

  const where = plan.places[0];
  const gap = plan.gaps[0];
  if (gap) {
    const near = gap.near && where ? gap.near.replace("{place}", where) : gap.near?.replace(/ (in|near) \{place\}/, "");
    return { rule: "dont-have", do: "say", note: [m.search_note_no_data({ what: gapWhat(gap.id, gap.what) }), near ? tryNote(near) : ""].filter(Boolean).join(" ") };
  }

  const ranked = (d.do === "place" || d.do === "nav") && d.patch?.rank !== undefined;
  if (ranked && STATIONS_RANKED.test(text)) {
    const id = d.patch?.layers?.find((l) => l !== "boro" && l !== "rent");
    return { rule: "dont-have-grain", do: "say", note: m.search_note_no_station_grain({ what: measureWords(id, d.patch?.cat) }) };
  }

  if (d.do === "place" && d.patch?.layers?.includes("subway") && /\b(stations?|stops?)\b/i.test(text))
    return { rule: "stations", do: "page", track: d.track, href: subwayMapHref(d.place.center[0], d.place.center[1], 14) };

  const placeFixed = plan.words.some((w) => w.fixed && w.sense?.tag === "place");
  if (plan.fixed && (FIXES.has(d.rule) || (d.rule === "asks-first" && placeFixed)) && plan.fixed !== text.toLowerCase().trim()) {
    const again = await rerun(plan.fixed);
    return { ...again, note: [m.search_note_read_as({ q: offered(plan.fixed) }), again.note].filter(Boolean).join(" ") };
  }

  if (plan.empty) return { rule: "unread", do: "say", note: `${m.search_note_unread()} ${m.search_note_examples()}` };

  const food = plan.subjects.some((s) => s.type === "kind" && s.id === "restaurants");
  const otherKind = plan.subjects.some((s) => s.type === "kind" && s.id !== "restaurants");
  if (food && !otherKind && where && !plan.unread.length && (d.rule === "kind-places" || d.rule === "license-kind-places" || d.rule === "not-parsed" || d.rule === "map")) {
    const asked = plan.words.filter((w) => w.sense?.tag === "subject" && w.sense.id === "restaurants").map((w) => w.fixed ?? w.w).filter((w) => !FOOD_STOP.test(w));
    const cat = restaurantAsk(text);
    const which = cat === "failing" ? "failing " : cat === "closed" ? "closed " : "";
    const best = cat === "best" ? " with the best grades" : "";
    return rerun(`${which}restaurants ${asked.join(" ")} in ${where}${best}`.replace(/\s+/g, " "));
  }

  if (where && !plan.subjects.length && !plan.unread.length && d.rule === "not-parsed") return rerun(where);

  if (plan.unread.length && SHOWS.has(d.rule)) {
    const read = plan.subjects.length ? readPart(plan) : "";
    return { rule: "unread-part", do: "say", note: `${m.search_note_unread_words({ words: plan.unread.join(" ") })} ${read ? tryNote(read) : m.search_note_examples()}` };
  }
  return d;
}
