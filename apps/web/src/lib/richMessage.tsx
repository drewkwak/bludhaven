// One sentence with markup inside it ("a median <b>$2,100</b> a month"), kept as one message
// (ADR 0037): each element goes into the message as a private-use character, and the text that
// comes back is split around them so the translation can move the element anywhere in its sentence.
import { Fragment, isValidElement, type ReactElement, type ReactNode } from "react";

const BASE = 0xe000;

/**
 * Calls the message with each element swapped for a marker, then returns the sentence with the
 * elements in place. Strings and numbers pass straight through (counts still pick the plural).
 */
export function rich<P extends Record<string, unknown>>(
  msg: (inputs: P) => string,
  inputs: { [K in keyof P]: P[K] | ReactElement },
): ReactNode {
  const nodes: ReactElement[] = [];
  const plain = {} as Record<string, unknown>;
  for (const [k, v] of Object.entries(inputs)) {
    if (isValidElement(v)) {
      plain[k] = String.fromCharCode(BASE + nodes.length);
      nodes.push(v);
    } else plain[k] = v;
  }
  const text = msg(plain as P);
  if (!nodes.length) return text;
  const out: ReactNode[] = [];
  let buf = "";
  for (const ch of text) {
    const i = ch.charCodeAt(0) - BASE;
    if (i >= 0 && i < nodes.length) {
      if (buf) out.push(buf);
      buf = "";
      out.push(<Fragment key={out.length}>{nodes[i]}</Fragment>);
    } else buf += ch;
  }
  if (buf) out.push(buf);
  return <>{out}</>;
}
