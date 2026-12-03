// A business named in a search: its page when the name is one location, a line asking which one for
// a chain named in full. Apart from the suggestion list's component, so the search router reads it
// without loading any styles.
import { m as msg } from "../paraglide/messages.js";
import type { DatasetManifest } from "@bludhaven/schema";
import { nameWords } from "@bludhaven/schema/businesses";
import { businessTitle, searchBusinesses, type Near } from "./businessSearch";

export interface BusinessFiles {
  manifest: () => Promise<DatasetManifest | undefined>;
  read: <T>(path: string) => Promise<T>;
}

// Names files read while typing, kept so Enter doesn't read them again.
const read = new Map<string, Promise<unknown>>();
export const cached =
  (files: BusinessFiles) =>
  <T>(path: string) => {
    if (!read.has(path))
      read.set(
        path,
        files.read<T>(path).catch(() => []),
      );
    return read.get(path) as Promise<T>;
  };

/**
 * The business Enter opens without a pick: the best match, when every word typed is in its name.
 * It gets a second at most, so a slow or missing names file never holds up the question.
 */
/**
 * The business a question names (QA-41): its id when it is one location, or, for a chain named in
 * full ("is joe's pizza clean"), a line asking which one, so the question doesn't fall through to a
 * citywide map. Null when no business is named, or the names don't load within a second.
 */
/** Text that reads as a question, not a name typed to find. */
const QUESTION =
  /^\s*(is|are|was|were|does|do|did|can|could|should|would|will|how|what|whats|what's|where|when|why|who|which|any|tell me|show me)\b/i;

/**
 * `understood`: the map already answers the text as a measure ("311 complaints", "noise complaints"),
 * so only a business named in full, with no words of its name left over, takes it from the map. "311"
 * alone is not a name for 311 Parking Corp. (QA-212).
 */
/** One location of a chain, to pick from the list the "which one" line names. */
export interface Branch {
  id: string;
  /** Its name and where it is, as the list shows it: "Sugarfish, 33 E 20th St, Manhattan". */
  label: string;
}

/** Locations listed for a chain named in full: enough to pick from; a longer chain needs a street. */
const LISTED = 12;

export async function nameMatch(
  q: string,
  files: BusinessFiles,
  understood = false,
  /** A neighborhood typed with the name: only businesses in or around it (lib/businessPlace). */
  near?: Near,
): Promise<{ id: string } | { which: string; branches: Branch[] } | null> {
  const top = searchBusinesses(q, files.manifest, cached(files), LISTED * 2, near).then((h) => {
    const b = h[0];
    if (!b) return null;
    // A question ("is it noisy", "where can I eat") opens a business only by its whole name, so a
    // word of the question that starts a name is not a pick (QA-193).
    // A street typed after the name that matches the location's address says the name was meant, though
    // the sign has a word more ("is Joe's Pizza, Carmine St clean" is Famous Joe's Pizza, 7 Carmine St).
    if ((QUESTION.test(q) || understood) && b.rest > 0 && !(b.placed && b.whole)) return null;
    if (b.whole) return { id: b.id };
    // "Which location?" only when the name is typed in full: "help" is no pick of "Help Desk Inc" (QA-326).
    if (!(b.named && b.rest === 0 && b.branches > 1)) return null;
    // The line names a list, so the list goes with it: every location under that name, to pick from.
    const key = sameName(b.name);
    const branches = h.filter((x) => sameName(x.name) === key).slice(0, LISTED).map(({ id, name, sub }) => ({ id, label: sub ? `${businessTitle(name)}, ${sub.split(", ").map(businessTitle).join(", ")}` : businessTitle(name) }));
    const more = b.branches > branches.length;
    return {
      which: more ? msg.tpl_biz_which_more({ name: businessTitle(b.name), n: String(b.branches), k: String(branches.length) }) : msg.tpl_biz_which({ name: businessTitle(b.name), n: String(b.branches) }),
      branches,
    };
  });
  return Promise.race([top, new Promise<null>((done) => setTimeout(() => done(null), 2000))]);
}

/** A name as the chain count reads it (lib/businessSearch): its words. */
const sameName = (n: string) => nameWords(n).join(" ");
