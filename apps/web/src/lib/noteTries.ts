// The searches a note offers (`Try "noise in bushwick".`), picked out so each runs on a tap.

/**
 * The quoted searches a note offers: each `Try "x"` or `try "x"` (in Spanish `Prueba "x"`), and any
 * "x" listed after it with "or" ("o").
 */
const TRY = /(\b(?:[Tt]ry|[Pp]rueba) |\b(?:or|o) )"([^"]+)"/g;
const LEAD = /\b(?:[Tt]ry|[Pp]rueba) /;

/** A note split into its text and the searches it offers. */
export function tryParts(note: string): (string | { q: string })[] {
  const parts: (string | { q: string })[] = [];
  let at = 0;
  for (const m of note.matchAll(TRY)) {
    if ((m[1] === "or " || m[1] === "o ") && !LEAD.test(note.slice(0, m.index))) continue;
    const start = m.index! + m[1]!.length;
    parts.push(note.slice(at, start), { q: m[2]! });
    at = start + m[2]!.length + 2;
  }
  parts.push(note.slice(at));
  return parts.filter((p) => p !== "");
}
