// What a partial reading left out ("Left out: rising"), kept with the stack it opened so the panel
// says it too: the note under the search box goes away at the next press (QA-429).
import { serializeChain, type Chain } from "@bludhaven/schema";

const notes = new Map<string, string>();

const keyOf = (chain: Chain) => JSON.stringify(serializeChain(chain));

export const keepChainNote = (chain: Chain, note: string) => void notes.set(keyOf(chain), note);

/** The note for this stack, while it is the one the words opened (an edit makes a new stack). */
export const chainNote = (chain: Chain): string | undefined => notes.get(keyOf(chain));
