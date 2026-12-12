// A search typed in another language, read into the words the search reader knows (ADR 0038).
// The reader, the router and the golden lists stay in one language; each other language is a
// phrasebook: patterns over the normalized search, each with the reader's words for it. A word no
// rule covers passes through as typed, so place names, addresses and English words still read.
//
// A phrasebook is data, so a language joins by adding one: Spanish matches whole words over the
// search padded with spaces; a language written without spaces can match without them.

/** One rule: a pattern over the normalized search padded with spaces, and the reader's words for it. */
export type Rule = readonly [RegExp, string];

export interface Phrasebook {
  /**
   * Place names written in this language, read as typed so no word rule takes them apart ("El
   * Barrio" is a neighborhood, not "the neighborhood"). The reader's own aliases say where they are.
   */
  names?: readonly string[];
  /** Applied in order, each over the whole search: longer phrases first. */
  rules: readonly Rule[];
  /**
   * The reader's phrases written back in this language, longest first, for the searches a note
   * offers ("Try …"): "noise complaints" → "quejas de ruido".
   */
  back: readonly (readonly [string, string])[];
}

/**
 * Lower case, no accents, no ¿ ¡ or other marks but those an address or a ZIP keeps. Chinese
 * punctuation (，。？！、：；「」（）) is full-width, its own characters that NFD leaves as they are, so
 * it is listed with the Latin marks; no Spanish or English search holds one, so they read as before.
 */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[¿¡?!,;:"“”«»()，。？！、：；「」『』（）《》【】～]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The search in the reader's words. Each clause is read on its own and the ", " between them kept:
 * a follow-up is the last question, ", ", then its turn ("ratas en Bushwick, en 2019"), and the next
 * turn replaces the one after the last comma, read again or not.
 */
export function readIn(text: string, book: Phrasebook): string {
  return text
    .split(/\s*,\s+/)
    .map((part) => readClause(part, book))
    .filter(Boolean)
    .join(", ");
}

function readClause(text: string, book: Phrasebook): string {
  let s = ` ${normalize(text)} `;
  // Names are set aside, longest first, as tokens no rule matches, and put back once the rules have run.
  const kept: string[] = [];
  for (const name of [...(book.names ?? [])].sort((a, b) => b.length - a.length)) {
    const re = new RegExp(` ${name} `, "g");
    for (let i = 0; i < 2; i++) s = s.replace(re, () => ` \uE000${kept.push(name) - 1}\uE000 `);
  }
  for (const [re, to] of book.rules) {
    // Twice, so two matches sharing a space ("de la") are both rewritten.
    for (let i = 0; i < 2; i++)
      s = s.replace(re, (...g) => ` ${to.replace(/\$(\d)/g, (_, n) => (g[Number(n)] as string | undefined) ?? "")} `);
  }
  return s.replace(/\uE000(\d+)\uE000/g, (_, i) => kept[Number(i)]!).replace(/\s+/g, " ").trim();
}

/** A search in the reader's words, written back in the language for a note to offer. */
export function writeBack(text: string, book: Phrasebook): string {
  // Matched whole words, in any case; the words no phrase covers keep their case ("Astoria").
  let s = ` ${text} `;
  for (const [en, native] of book.back) {
    const re = new RegExp(` ${en.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} `, "gi");
    for (let i = 0; i < 2; i++) s = s.replace(re, ` ${native} `);
  }
  return s.trim();
}
