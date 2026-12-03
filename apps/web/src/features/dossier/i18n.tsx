// Helpers for this folder's translated text (ADR 0037): a sentence with nodes inside it (a bold
// number, a link), lists joined the way each language joins them, and a sentence's first letter.
import { Fragment, type ReactNode } from "react";
import { m } from "../../paraglide/messages.js";

const OPEN = "\ue000",
  SHUT = "\ue001";
const SLOT = /\ue000(\d+)\ue001/;

/** A stand-in for the i-th node of `rich()`, passed to a message as a placeholder's value. */
export const slot = (i: number) => `${OPEN}${i}${SHUT}`;

/**
 * A translated sentence with nodes where its slots were: `rich(m.x({ n: slot(0) }), <b>3</b>)`.
 * The message keeps the whole sentence, so each language puts the bold number where it belongs.
 */
export function rich(text: string, ...nodes: ReactNode[]): ReactNode {
  const parts = text.split(SLOT);
  if (parts.length === 1) return text;
  return parts.map((p, i) => (i % 2 ? <Fragment key={i}>{nodes[Number(p)]}</Fragment> : p));
}

/** "a", "a and b", "a, b and c": joined as the language joins a list, with no serial comma in English. */
export function listOf(xs: readonly string[]): string {
  if (xs.length <= 1) return xs[0] ?? "";
  if (xs.length === 2) return m.bld_list_two({ a: xs[0]!, b: xs[1]! });
  return m.bld_list_many({ rest: xs.slice(0, -1).join(m.bld_list_sep()), last: xs[xs.length - 1]! });
}

/** A sentence's first letter in capitals, for a message that may open with a lower-case word. */
export const upFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
