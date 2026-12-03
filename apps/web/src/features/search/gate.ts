// The reader's check on what the search steps decided (lib/plan). A search with a word the reader
// couldn't read is never shown as if it had been read: it is said back, with the part that was read
// to try instead. A search for something Pier holds no data on says so. A typo of a place or a known
// word is read as that word and the search runs again. Steps that name a thing outright (an address,
// a building, a business, a page) are left as they are.
import type { Decision } from "./route";
import { readPart, type Plan } from "../../lib/plan/read";
import { addressesIn } from "../../lib/addresses";
import { laneAsked, laneOf } from "../../lib/lotLane";
import { homeViewAt, lotSection } from "../../lib/lotSection";
import { subwayMapHref } from "../../lib/tripAsk";
import { restaurantAsk } from "../../lib/restaurantAsk";
import { gapWhat, offered, tryNote } from "../../lib/lang/notes";
import { m } from "../../paraglide/messages.js";

/** Decisions the reader checks: those drawn from the question's words, not from a name or address. */
const READ_FROM_WORDS = new Set([
  "map",
  "steps",
  "stack",
  "compare",
  "license-kind",
  "license-kind-places",
  "kind-places",
  "not-parsed",
  "nonsense",
  "named-place",
  "asks-first",
  "about-address",
]);
/** Of those, the ones that draw a map or a list as if every word were read. */
const SHOWS = new Set([
  "not-parsed",
  "map",
  "steps",
  "stack",
  "compare",
  "license-kind",
  "license-kind-places",
  "kind-places",
  "named-place",
]);

/** Whether the reader checks this decision (loading place names and kinds only when it does). */
export const checks = (d: Decision) => READ_FROM_WORDS.has(d.rule);

/** Decisions a typo can be behind: no reading, or a reading with a place it couldn't find. */
const FIXES = new Set(["not-parsed", "nonsense", "map", "kind-places", "license-kind", "license-kind-places"]);

const examples = () => m.search_note_examples();

export type Rerun = (text: string) => Promise<Decision>;
export type Read = (text: string) => Promise<Plan | undefined>;

/** Rats and mice, which a building's rodent inspections answer (lib/askLocal ratQuery). */
const RODENTS = /\b(rats?|mice|mouse|rodents?)\b/i;

/** Asks a building's own report answers: how many, which, show me. Not a comparison, a ranking or a "why". */
const BUILDING_ASKS = new Set(["count", "list", "about"]);

export async function gate(text: string, d: Decision, plan: Plan, rerun: Rerun, read?: Read): Promise<Decision> {
  if (!READ_FROM_WORDS.has(d.rule)) return d;
  // "rats at 1 Stuyvesant Oval", "violations at 350 5th Ave": measures of one building are on its report.
  if (d.rule === "about-address") {
    const at = addressesIn(text);
    const i = at.length === 1 ? text.toLowerCase().indexOf(at[0]!.toLowerCase()) : -1;
    const head = i > 0 ? await read?.(text.slice(0, i)) : undefined;
    // "Any bedbugs at 1 Stuyvesant Oval", "how many evictions has it had": a count of one of the
    // building's own records is answered in words, by year against its block (lib/lotLane), where
    // the question was asked, not by the top of its page.
    if ((laneOf(text) || RODENTS.test(text)) && laneAsked(text)) return d;
    if (
      head?.subjects.length &&
      head.subjects.every((s) => s.type === "measure") &&
      head.asks.every((a) => BUILDING_ASKS.has(a)) &&
      !head.unread.length &&
      !head.places.length
    ) {
      // What is around the building (flood, schools, noise, safety) is the home view's, which Ask's
      // local answer opens; the building's page doesn't lead with it.
      if (homeViewAt(text) !== null) return d;
      const there = await rerun(at[0]!);
      // The building's page opens at the section the words asked about, not at its top.
      if (there.rule === "address" && there.do === "hit") return { ...there, hit: { ...there.hit, at: lotSection(text) } };
      if (there.rule === "address") return there;
    }
    return d;
  }
  const where = plan.places[0];
  // "uber prices", "weather in Brooklyn": no data for it, said plainly, with the nearest real search.
  const gap = plan.gaps[0];
  if (gap) {
    const near = gap.near && where ? gap.near.replace("{place}", where) : gap.near?.replace(/ (in|near) \{place\}/, "");
    return {
      rule: "dont-have",
      do: "say",
      note: [m.search_note_no_data({ what: gapWhat(gap.id, gap.what) }), near ? tryNote(near) : ""].filter(Boolean).join(" "),
    };
  }
  // "Subway stations in Astoria": stations are the subway map's dots, shown around the place.
  if (d.do === "place" && d.patch?.layers?.includes("subway") && /\b(stations?|stops?)\b/i.test(text)) {
    const [lon, lat] = d.place.center;
    return { rule: "stations", do: "page", track: d.track, href: subwayMapHref(lon, lat, 14) };
  }
  // "wiliamsburg rent": read as "williamsburg rent", and said so. Only where the steps found no reading of their own: "bike lanes" is a measure they read, not "bike lines".
  // A misspelled place under a question Ask would take ("rats in willamsburg"): Ask would look the
  // place up slowly, when the reader has already found it.
  const placeFixed = plan.words.some((w) => w.fixed && w.sense?.tag === "place");
  if (plan.fixed && (FIXES.has(d.rule) || (d.rule === "asks-first" && placeFixed)) && plan.fixed !== text.toLowerCase().trim()) {
    const again = await rerun(plan.fixed);
    return { ...again, note: [m.search_note_read_as({ q: offered(plan.fixed) }), again.note].filter(Boolean).join(" ") };
  }
  // "hi", "qwerty": nothing a search can use.
  if (plan.empty) return { rule: "unread", do: "say", note: `${m.search_note_unread()} ${examples()}` };
  // "coffee shops in Williamsburg": restaurants of that kind, from the inspected restaurants list.
  const food = plan.subjects.some((s) => s.type === "kind" && s.id === "restaurants");
  const otherKind = plan.subjects.some((s) => s.type === "kind" && s.id !== "restaurants");
  if (
    food &&
    !otherKind &&
    where &&
    !plan.unread.length &&
    (d.rule === "kind-places" || d.rule === "license-kind-places" || d.rule === "not-parsed" || d.rule === "map")
  ) {
    const words = plan.words
      .filter((w) => w.sense?.tag === "subject" && w.sense.id === "restaurants")
      .map((w) => w.fixed ?? w.w);
    // The grade and inspection words say which restaurants ("failing", "the best grades"), not a cuisine.
    const asked = words.filter((w) => !/^(restaurants?|health|food|safety|grades?|graded|letter|inspections?|inspectors?|codes?|ratings?|scores?|violations?|department)$/.test(w));
    const cat = restaurantAsk(text);
    const which = cat === "failing" ? "failing " : cat === "closed" ? "closed " : "";
    const best = cat === "best" ? " with the best grades" : "";
    return rerun(`${which}restaurants ${asked.join(" ")} in ${where}${best}`.replace(/\s+/g, " "));
  }
  // "tell me about Astoria", "what's Bushwick like": the place itself.
  if (where && !plan.subjects.length && !plan.unread.length && d.rule === "not-parsed") return rerun(where);
  // A word left unread under a map or a list: say which, and offer the part that was read.
  if (plan.unread.length && SHOWS.has(d.rule)) {
    const part = readPart(plan);
    const read = plan.subjects.length ? part : "";
    return {
      rule: "unread-part",
      do: "say",
      note: `${m.search_note_unread_words({ words: plan.unread.join(" ") })} ${read ? tryNote(read) : examples()}`,
    };
  }
  return d;
}
