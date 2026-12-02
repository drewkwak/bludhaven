// The notes a search says back (features/search/gate, lib/followup), in the page's language. The
// searches a note offers are written in the reader's words; on a page in another language they are
// written back in it, so a tap reads them the way they were typed.
import { m } from "../../paraglide/messages.js";
import { getLocale } from "../i18n";
import { inLanguage } from ".";

/** A search the reader can run, in the page's language. */
export const offered = (q: string): string => inLanguage(q, getLocale());

/** "Try "x"." with x in the page's language. */
export const tryNote = (q: string): string => m.search_note_try({ q: offered(q) });

/** What Pier holds nothing for ("weather"), by the gap's id, in the page's language. */
export function gapWhat(id: string, what: string): string {
  const say = (m as unknown as Record<string, (() => string) | undefined>)[`search_gap_${id}`];
  return say ? say() : what;
}
