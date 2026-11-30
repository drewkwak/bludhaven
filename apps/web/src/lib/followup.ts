// A follow-up asked under an answer ("what sort of crimes?" after "is crime going up in Bed-Stuy"):
// read against the question before it. A follow-up that names no place is about the place the last
// question was about, and "what about Bushwick" asks the last question again for Bushwick. Pure:
// the box (features/ask/FollowUp) runs the question this returns, so the words it adds are on screen.
import type { Places } from "./data";
import { parseQuestion, trailingPlace } from "./parse";
import { addressesIn } from "./addresses";

/** What the last question was about: its place by name, and the question itself. */
export interface Context {
  /** The place the last question was about ("Bedford-Stuyvesant"), if it was about one. */
  place?: string;
  /** The last question as asked. */
  q?: string;
}

const ABOUT = /^\s*(?:and\s+|so\s+)?(?:what|how)\s+about\s+(.+?)\s*[?.!]*$/i;
const AND = /^\s*and\s+(?:in\s+)?(.+?)\s*[?.!]*$/i;

/** The place a question was asked about, by the name a question can name it by. */
export function placeOf(q: string, places: Places | undefined): string | undefined {
  const p = parseQuestion(q, places).place;
  if (p && p.kind !== "address") return p.name.replace(/\s*\(around .*\)$/, "");
  const a = addressesIn(q, 1)[0];
  return a ?? trailingPlace(q)?.name;
}

/**
 * The question a follow-up asks, and the place it was read for when that place came from the
 * question before ("about Bedford-Stuyvesant"). A follow-up that names its own place is left as typed.
 */
export function followUp(text: string, ctx: Context, places: Places | undefined): { q: string; about?: string } {
  const typed = text.trim();
  // "What about Bushwick?", "and Bushwick": the last question, for the place named now.
  const other = ABOUT.exec(typed)?.[1] ?? AND.exec(typed)?.[1];
  if (other && ctx.q && parseQuestion(other, places).place) {
    const topic = (trailingPlace(ctx.q)?.rest ?? ctx.q).replace(/[?.!\s]+$/, "");
    return { q: `${topic} in ${other}` };
  }
  const p = parseQuestion(typed, places);
  const named = !!p.place || !!p.compare || addressesIn(typed, 1).length > 0 || !!trailingPlace(typed);
  if (named || !ctx.place) return { q: typed };
  return { q: `${typed.replace(/[?.!\s]+$/, "")} in ${ctx.place}`, about: ctx.place };
}
