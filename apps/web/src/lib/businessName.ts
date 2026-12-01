// A business named in a search: its page when the name is one location, a line asking which one for
// a chain named in full. Apart from the suggestion list's component, so the search router reads it
// without loading any styles.
import type { DatasetManifest } from "@bludhaven/schema";
import { businessTitle, searchBusinesses } from "./businessSearch";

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
export async function nameMatch(
  q: string,
  files: BusinessFiles,
  understood = false,
): Promise<{ id: string } | { which: string } | null> {
  const top = searchBusinesses(q, files.manifest, cached(files), 1).then((h) => {
    const b = h[0];
    if (!b) return null;
    // A question ("is it noisy", "where can I eat") opens a business only by its whole name, so a
    // word of the question that starts a name is not a pick (QA-193).
    if ((QUESTION.test(q) || understood) && b.rest > 0) return null;
    if (b.whole) return { id: b.id };
    // "Which location?" only when the name is typed in full: "help" is no pick of "Help Desk Inc" (QA-326).
    return b.named && b.rest === 0 && b.branches > 1
      ? {
          which: `${businessTitle(b.name)} has ${b.branches} locations. Pick one from the list, or add a street or borough.`,
        }
      : null;
  });
  return Promise.race([top, new Promise<null>((done) => setTimeout(() => done(null), 2000))]);
}
