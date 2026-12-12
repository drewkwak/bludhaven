// Shared text normalization, word splitting, and ordinal street matching.

/** Remove combining diacritical marks after NFD decomposition ("café" -> "cafe"). */
export const stripDiacritics = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Lower case, diacritics stripped, non-alphanumeric folded to single spaces. */
export const norm = (s: string): string =>
  stripDiacritics(s.toLowerCase())
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Like `norm`, but drops apostrophes before splitting so "Joe's" -> "joes". */
export const normTight = (s: string): string =>
  stripDiacritics(s.toLowerCase())
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Normalized words of a string (empty list when blank). */
export const words = (s: string): string[] => {
  const n = norm(s);
  return n ? n.split(" ") : [];
};

/** Normalized words of a business or place name, optionally dropping short/stop words. */
export const nameWords = (s: string, stop?: ReadonlySet<string>, minLen = 1): string[] =>
  words(s).filter((w) => w.length >= minLen && (!stop || !stop.has(w)));

/** An integer with an optional English ordinal suffix: "1", "2nd", "42nd", "125th". */
export const ORDINAL_RE = /^\d+(?:st|nd|rd|th)?$/i;

/** Strip an English ordinal suffix from a single number token ("24th" -> "24"). */
export const stripOrdinal = (s: string): string => s.replace(/^(\d+)(?:st|nd|rd|th)$/i, "$1");
