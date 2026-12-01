// The reader's check on what the search steps decided (lib/plan). A search with a word the reader
// couldn't read is never shown as if it had been read: it is said back, with the part that was read
// to try instead. A search for something Pier holds no data on says so. A typo of a place or a known
// word is read as that word and the search runs again. Steps that name a thing outright (an address,
// a building, a business, a page) are left as they are.
import type { Decision } from "./route";
import { readPart, type Plan } from "../../lib/plan/read";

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
]);
/** Of those, the ones that draw a map or a list as if every word were read. */
const SHOWS = new Set([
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

const EXAMPLES = `Try a place ("Astoria"), an address, or a question like "rats in Bushwick".`;

export type Rerun = (text: string) => Promise<Decision>;

export async function gate(text: string, d: Decision, plan: Plan, rerun: Rerun): Promise<Decision> {
  if (!READ_FROM_WORDS.has(d.rule)) return d;
  // "wiliamsburg rent": read as "williamsburg rent", and said so.
  // Only where the steps found no reading of their own: "bike lanes" is a measure they read, not "bike lines".
  if (plan.fixed && FIXES.has(d.rule) && plan.fixed !== text.toLowerCase().trim()) {
    const again = await rerun(plan.fixed);
    return { ...again, note: [`Read as "${plan.fixed}".`, again.note].filter(Boolean).join(" ") };
  }
  const where = plan.places[0];
  // "uber prices", "weather in Brooklyn": no data for it, said plainly, with the nearest real search.
  const gap = plan.gaps[0];
  if (gap) {
    const near = gap.near && where ? gap.near.replace("{place}", where) : gap.near?.replace(/ (in|near) \{place\}/, "");
    return {
      rule: "dont-have",
      do: "say",
      note: `Pier has no ${gap.what}.${near ? ` Try "${near}".` : ""}`,
    };
  }
  // "hi", "qwerty": nothing a search can use.
  if (plan.empty) return { rule: "unread", do: "say", note: `Couldn't read that. ${EXAMPLES}` };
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
    const asked = words.filter((w) => !/^restaurants?$/.test(w));
    return rerun(`restaurants ${asked.join(" ")} in ${where}`.replace(/\s+/g, " "));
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
      note: `Couldn't read "${plan.unread.join(" ")}".${read ? ` Try "${read}".` : ` ${EXAMPLES}`}`,
    };
  }
  return d;
}
